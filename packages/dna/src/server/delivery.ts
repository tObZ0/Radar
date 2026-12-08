import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import { getChain } from "@radar/chains";
import { prisma, Prisma, type DnaAlert, type DnaChannel, type DnaChannelKind, type DnaPlan } from "@radar/db";
import type { AlertKind } from "../alerts";
import { DEMO_CHAIN_ID, DEMO_NETWORK } from "../sources/demo";
import { dnaConfig } from "./config";
import { EmailNotConfiguredError, emailSender } from "./email";
import { networkSlug } from "./networks";
import { can, effectivePlan, limitsFor } from "./plans";
import { blockedAddressReason, UnsafeUrlError, validateWebhookUrl } from "./ssrf";
import { sendTelegram, TELEGRAM_CHAT_RE } from "./telegram";
import { DeliveryError, newWebhookSecret, postWebhook, SIGNATURE_HEADER, signPayload, webhookPolicy } from "./webhook";

export const SEVERITIES = ["info", "notable", "high"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const ALERT_KINDS: AlertKind[] = ["NEW_TOKEN", "LARGE_TX", "DISPOSAL", "NEW_COUNTERPARTY", "BEHAVIOR_CHANGE", "ACCUMULATION"];
const KIND_LABEL: Record<string, string> = { NEW_TOKEN: "New token", LARGE_TX: "Large transaction", DISPOSAL: "Disposal", NEW_COUNTERPARTY: "New interaction", BEHAVIOR_CHANGE: "Behaviour change", ACCUMULATION: "Accumulation" };
const rank = (s: string) => Math.max(0, SEVERITIES.indexOf(s as Severity));

/** Alerts older than this when a channel first sees them are not delivered (no history blast). */
const ENQUEUE_WINDOW_MS = 24 * 3600_000;
const LEASE_MS = 2 * 60_000;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 6 * 3600_000;

/** Exponential backoff after the n-th failed attempt: 30 s, 2 min, 8 min, 32 min, ~2 h, capped at 6 h, plus up to 10% jitter. */
export function backoffMs(attempt: number, jitter = Math.random()): number {
  const base = Math.min(BASE_BACKOFF_MS * 4 ** Math.max(0, attempt - 1), MAX_BACKOFF_MS);
  return Math.round(base * (1 + 0.1 * jitter));
}

export interface WebhookConfig {
  url: string;
}
export interface TelegramConfig {
  chatId: string;
}
export interface EmailConfig {
  to: string;
  verify?: { hash: string; expiresAt: string; sentAt: string; attempts: number } | null;
}

export class ChannelInputError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

const policy = () => webhookPolicy({ NODE_ENV: process.env.NODE_ENV, allowLoopback: dnaConfig().DNA_WEBHOOK_ALLOW_LOOPBACK });

/** Validate a webhook URL statically and, best effort, its current DNS answers. */
export async function checkWebhookUrl(raw: string): Promise<string> {
  const p = policy();
  let u: URL;
  try {
    u = validateWebhookUrl(raw, p);
  } catch (e) {
    throw new ChannelInputError("UNSAFE_URL", (e as Error).message);
  }
  const host = u.hostname.replace(/^\[|\]$/g, "");
  try {
    for (const a of await lookup(host, { all: true, verbatim: true })) {
      const why = blockedAddressReason(a.address, p);
      if (why) throw new UnsafeUrlError(`Webhook target not allowed: ${host} resolves to ${why}`);
    }
  } catch (e) {
    if (e instanceof UnsafeUrlError) throw new ChannelInputError("UNSAFE_URL", e.message);
    // Unresolvable now is not fatal: the address is checked again on every send.
  }
  return u.toString();
}

const EMAIL_RE = /^[^\s@<>()[\],;:"]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export interface ChannelInput {
  kind: DnaChannelKind;
  name: string;
  target: string;
  minSeverity?: Severity;
  kinds?: string[];
}

/** IDs of webhook channels that deliver live-network alerts without the alertDelivery feature (the oldest N). */
async function liveWebhookIds(workspaceId: string, plan: DnaPlan): Promise<Set<string>> {
  const n = limitsFor(plan).freeWebhooks;
  const rows = await prisma.dnaChannel.findMany({ where: { workspaceId, kind: "WEBHOOK" }, orderBy: { createdAt: "asc" }, take: n, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}

/**
 * Plan gate. Pro delivers everything. Free delivers through its first webhook
 * only; other channels (Telegram, email) deliver demo-network alerts only, in
 * line with the rule that the demo network unlocks every feature for evaluation.
 */
export function deliveryAllowed(plan: DnaPlan, channel: Pick<DnaChannel, "id" | "kind">, alert: Pick<DnaAlert, "chainId">, liveWebhooks: Set<string>): boolean {
  if (can(plan, "alertDelivery", { demo: alert.chainId === DEMO_CHAIN_ID })) return true;
  return channel.kind === "WEBHOOK" && liveWebhooks.has(channel.id);
}

export function matchesFilters(channel: Pick<DnaChannel, "minSeverity" | "kinds">, alert: Pick<DnaAlert, "severity" | "kind">): boolean {
  if (rank(alert.severity) < rank(channel.minSeverity)) return false;
  return channel.kinds.length === 0 || channel.kinds.includes(alert.kind);
}

export async function createChannel(workspaceId: string, input: ChannelInput): Promise<{ channel: DnaChannel; secret: string | null }> {
  const plan = await effectivePlan(workspaceId);
  const limits = limitsFor(plan);
  const existing = await prisma.dnaChannel.findMany({ where: { workspaceId }, select: { kind: true } });
  if (existing.length >= limits.channels) throw new ChannelInputError("LIMIT_REACHED", `Your plan allows ${limits.channels} notification channels.`, 402);
  if (input.kind === "WEBHOOK" && !limits.features.alertDelivery && existing.filter((c) => c.kind === "WEBHOOK").length >= limits.freeWebhooks)
    throw new ChannelInputError("PLAN_REQUIRED", `The Free plan includes ${limits.freeWebhooks} webhook. More webhooks require Wallet DNA Pro.`, 402);
  let config: Prisma.InputJsonValue;
  let secret: string | null = null;
  if (input.kind === "WEBHOOK") {
    config = { url: await checkWebhookUrl(input.target) } satisfies WebhookConfig;
    secret = newWebhookSecret();
  } else if (input.kind === "TELEGRAM") {
    const chatId = input.target.trim();
    if (!TELEGRAM_CHAT_RE.test(chatId)) throw new ChannelInputError("INVALID_TARGET", "Enter a numeric Telegram chat id (or @channelname).");
    config = { chatId } satisfies TelegramConfig;
  } else {
    const to = input.target.trim().toLowerCase();
    if (!EMAIL_RE.test(to) || to.length > 254) throw new ChannelInputError("INVALID_TARGET", "Enter a valid email address.");
    config = { to, verify: null } satisfies EmailConfig;
  }
  const kinds = (input.kinds ?? []).filter((k) => ALERT_KINDS.includes(k as AlertKind));
  const channel = await prisma.dnaChannel.create({ data: { workspaceId, kind: input.kind, name: input.name.trim().slice(0, 60) || input.kind.toLowerCase(), config, secret, minSeverity: input.minSeverity ?? "info", kinds } });
  return { channel, secret };
}

export async function rotateWebhookSecret(channelId: string): Promise<string> {
  const secret = newWebhookSecret();
  await prisma.dnaChannel.update({ where: { id: channelId }, data: { secret } });
  return secret;
}

// ───────────────────────────── message rendering

type AlertWithWatch = DnaAlert & { watch: { label: string | null } | null };

export function alertLink(alert: Pick<DnaAlert, "chainId" | "address">): string | null {
  const base = dnaConfig().DNA_APP_URL;
  return base ? `${base.replace(/\/$/, "")}/wallet/${networkSlug(alert.chainId)}/${alert.address}` : null;
}

const networkName = (chainId: number) => (chainId === DEMO_CHAIN_ID ? DEMO_NETWORK.name : getChain(chainId)?.name ?? String(chainId));

export function alertPayload(alert: AlertWithWatch, event: "alert" | "test" = "alert") {
  const demo = alert.chainId === DEMO_CHAIN_ID;
  return {
    type: event === "test" ? "dna.test" : "dna.alert",
    demo,
    alert: { id: alert.id, kind: alert.kind, severity: alert.severity, title: alert.title, body: alert.body, txHash: alert.txHash, token: alert.token, occurredAt: alert.occurredAt.toISOString(), createdAt: alert.createdAt.toISOString() },
    wallet: { address: alert.address, label: alert.watch?.label ?? null },
    network: { slug: networkSlug(alert.chainId), chainId: alert.chainId, name: networkName(alert.chainId) },
    link: event === "test" ? null : alertLink(alert),
  };
}

/** Plain text for Telegram and email. Sent without markup, so no escaping is required. */
export function alertText(alert: AlertWithWatch, event: "alert" | "test" = "alert"): { subject: string; text: string } {
  const demo = alert.chainId === DEMO_CHAIN_ID;
  const prefix = event === "test" ? "[TEST] " : demo ? "[DEMO] " : "";
  const sev = alert.severity.charAt(0).toUpperCase() + alert.severity.slice(1);
  const wallet = alert.watch?.label ? `${alert.watch.label} (${alert.address})` : alert.address;
  const link = event === "test" ? null : alertLink(alert);
  const lines = [
    `${prefix}Wallet DNA · ${sev} · ${KIND_LABEL[alert.kind] ?? alert.kind}`,
    "",
    alert.title,
    alert.body,
    "",
    `Wallet: ${wallet}`,
    `Network: ${demo ? "Demo network (synthetic data, not real on-chain activity)" : networkName(alert.chainId)}`,
    alert.txHash ? `Transaction: ${alert.txHash}` : null,
    `Activity: ${alert.occurredAt.toISOString().replace("T", " ").slice(0, 16)} UTC`,
    link ? "" : null,
    link,
  ].filter((l): l is string => l !== null);
  return { subject: `${prefix}${alert.title}`.slice(0, 200), text: lines.join("\n").trim() };
}

async function sendToChannel(channel: DnaChannel, alert: AlertWithWatch, deliveryId: string, event: "alert" | "test"): Promise<void> {
  if (channel.kind === "WEBHOOK") {
    const cfg = channel.config as unknown as WebhookConfig;
    if (!channel.secret) throw new DeliveryError("Webhook channel has no signing secret", true);
    const body = JSON.stringify({ id: deliveryId, ...alertPayload(alert, event) });
    await postWebhook(cfg.url, body, { [SIGNATURE_HEADER]: signPayload(channel.secret, body), "X-DNA-Delivery": deliveryId, "X-DNA-Event": event }, policy());
    return;
  }
  const { subject, text } = alertText(alert, event);
  if (channel.kind === "TELEGRAM") return sendTelegram((channel.config as unknown as TelegramConfig).chatId, text);
  const cfg = channel.config as unknown as EmailConfig;
  if (!channel.verifiedAt) throw new DeliveryError("Email address is not verified", true);
  const sender = emailSender(dnaConfig());
  if (!sender.delivers) {
    if (process.env.NODE_ENV !== "production") await sender.send({ to: cfg.to, subject, text }); // dev: log only
    throw new DeliveryError(new EmailNotConfiguredError().message, true);
  }
  try {
    await sender.send({ to: cfg.to, subject, text });
  } catch (e) {
    const status = (e as { status?: number }).status ?? 0;
    throw new DeliveryError((e as Error).message, status >= 400 && status < 500 && status !== 429);
  }
}

// ───────────────────────────── outbox

/**
 * Create PENDING deliveries for recent alerts that match each enabled
 * channel's filters and the workspace plan. Idempotent: the (alertId,
 * channelId) unique key makes repeated runs no-ops.
 */
export async function enqueueDeliveries(opts: { workspaceId?: string } = {}): Promise<number> {
  const channels = await prisma.dnaChannel.findMany({ where: { enabled: true, workspaceId: opts.workspaceId, OR: [{ kind: { not: "EMAIL" } }, { verifiedAt: { not: null } }] } });
  const byWs = new Map<string, DnaChannel[]>();
  for (const c of channels) byWs.set(c.workspaceId, [...(byWs.get(c.workspaceId) ?? []), c]);
  const windowStart = new Date(Date.now() - ENQUEUE_WINDOW_MS);
  let created = 0;
  for (const [workspaceId, list] of byWs) {
    const plan = await effectivePlan(workspaceId);
    const live = await liveWebhookIds(workspaceId, plan);
    for (const ch of list) {
      const since = ch.createdAt > windowStart ? ch.createdAt : windowStart;
      const alerts = await prisma.dnaAlert.findMany({ where: { workspaceId, createdAt: { gte: since }, deliveries: { none: { channelId: ch.id } } }, select: { id: true, chainId: true, severity: true, kind: true }, orderBy: { createdAt: "asc" }, take: 500 });
      const data = alerts.filter((a) => matchesFilters(ch, a) && deliveryAllowed(plan, ch, a, live)).map((a) => ({ alertId: a.id, channelId: ch.id }));
      if (data.length) created += (await prisma.dnaDelivery.createMany({ data, skipDuplicates: true })).count;
    }
  }
  return created;
}

/** Atomically lease due deliveries so concurrent workers never send the same row twice. */
async function claimDue(limit: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    UPDATE "DnaDelivery" SET "lockedUntil" = now() + make_interval(secs => ${LEASE_MS / 1000}), "updatedAt" = now()
    WHERE id IN (
      SELECT id FROM "DnaDelivery"
      WHERE status = 'PENDING' AND "nextAttemptAt" <= now() AND ("lockedUntil" IS NULL OR "lockedUntil" < now())
      ORDER BY "nextAttemptAt" LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    ) RETURNING id`);
  return rows.map((r) => r.id);
}

export type DeliveryOutcome = "sent" | "retry" | "failed" | "skipped";

/** Attempt one leased delivery and record the outcome. */
export async function attemptDelivery(id: string): Promise<DeliveryOutcome> {
  const d = await prisma.dnaDelivery.findUnique({ where: { id }, include: { channel: true, alert: { include: { watch: { select: { label: true } } } } } });
  if (!d || d.status !== "PENDING") return "skipped";
  const attempts = d.attempts + 1;
  const now = new Date();
  try {
    if (!d.channel.enabled) throw new DeliveryError("Channel is disabled", true);
    await sendToChannel(d.channel, d.alert, d.id, "alert");
    await prisma.$transaction([
      prisma.dnaDelivery.update({ where: { id }, data: { status: "SENT", attempts, sentAt: now, lockedUntil: null, lastError: null } }),
      prisma.dnaChannel.update({ where: { id: d.channelId }, data: { lastSuccessAt: now } }),
    ]);
    return "sent";
  } catch (e) {
    const err = e instanceof DeliveryError ? e : new DeliveryError((e as Error).message);
    const final = err.permanent || attempts >= dnaConfig().DNA_DELIVERY_MAX_ATTEMPTS;
    const msg = err.message.slice(0, 300);
    await prisma.$transaction([
      prisma.dnaDelivery.update({ where: { id }, data: { status: final ? "FAILED" : "PENDING", attempts, lockedUntil: null, lastError: msg, nextAttemptAt: final ? d.nextAttemptAt : new Date(now.getTime() + backoffMs(attempts)) } }),
      prisma.dnaChannel.update({ where: { id: d.channelId }, data: { lastError: msg, lastErrorAt: now } }),
    ]);
    return final ? "failed" : "retry";
  }
}

/** Worker step: enqueue new deliveries, then send everything that is due. */
export async function processDeliveries(opts: { limit?: number; concurrency?: number; log?: (m: string, x?: unknown) => void } = {}) {
  const enqueued = await enqueueDeliveries();
  const ids = await claimDue(opts.limit ?? 50);
  const tally: Record<DeliveryOutcome, number> = { sent: 0, retry: 0, failed: 0, skipped: 0 };
  const conc = Math.max(1, opts.concurrency ?? 5);
  for (let i = 0; i < ids.length; i += conc) {
    const outcomes = await Promise.all(
      ids.slice(i, i + conc).map((id) =>
        attemptDelivery(id).catch((e) => {
          opts.log?.("delivery attempt crashed", { id, err: (e as Error).message });
          return "retry" as const;
        }),
      ),
    );
    for (const o of outcomes) tally[o]++;
  }
  return { enqueued, claimed: ids.length, ...tally };
}

// ───────────────────────────── test sends and email verification

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const VERIFY_TTL_MS = 30 * 60_000;
const VERIFY_RESEND_MS = 60_000;
const VERIFY_MAX_ATTEMPTS = 5;

/** Send a 6-digit verification code to an email channel's address. */
export async function sendEmailVerification(channel: DnaChannel): Promise<void> {
  const cfg = channel.config as unknown as EmailConfig;
  if (cfg.verify && Date.now() - Date.parse(cfg.verify.sentAt) < VERIFY_RESEND_MS) throw new ChannelInputError("TOO_SOON", "A code was sent less than a minute ago.", 429);
  const sender = emailSender(dnaConfig());
  // Never write a usable code to production logs.
  if (!sender.delivers && process.env.NODE_ENV === "production") throw new ChannelInputError("NOT_CONFIGURED", new EmailNotConfiguredError().message, 503);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = Date.now();
  await prisma.dnaChannel.update({ where: { id: channel.id }, data: { config: { ...cfg, verify: { hash: sha256(`${channel.id}:${code}`), expiresAt: new Date(now + VERIFY_TTL_MS).toISOString(), sentAt: new Date(now).toISOString(), attempts: 0 } } as unknown as Prisma.InputJsonValue } });
  try {
    await sender.send({ to: cfg.to, subject: `Wallet DNA verification code: ${code}`, text: `Your Wallet DNA verification code is ${code}.\n\nEnter it in Alerts → Notification channels to receive watchlist alerts at this address. It expires in 30 minutes.\n\nIf you did not request this, ignore this message; no alerts will be sent.` });
  } catch (e) {
    throw new ChannelInputError("SEND_FAILED", `Could not send the verification email: ${(e as Error).message.slice(0, 200)}`, 502);
  }
  if (!sender.delivers) throw new ChannelInputError("NOT_CONFIGURED", `${new EmailNotConfiguredError().message}. The code was written to the server log only.`, 503);
}

export async function verifyEmailChannel(channel: DnaChannel, code: string): Promise<boolean> {
  const cfg = channel.config as unknown as EmailConfig;
  const v = cfg.verify;
  if (!v || Date.parse(v.expiresAt) < Date.now()) throw new ChannelInputError("CODE_EXPIRED", "No valid code. Send a new one.");
  if (v.attempts >= VERIFY_MAX_ATTEMPTS) throw new ChannelInputError("TOO_MANY_ATTEMPTS", "Too many attempts. Send a new code.", 429);
  const ok = /^\d{6}$/.test(code) && timingSafeEqual(Buffer.from(sha256(`${channel.id}:${code}`)), Buffer.from(v.hash));
  await prisma.dnaChannel.update({
    where: { id: channel.id },
    data: ok ? { verifiedAt: new Date(), lastError: null, config: { to: cfg.to, verify: null } } : { config: { ...cfg, verify: { ...v, attempts: v.attempts + 1 } } as unknown as Prisma.InputJsonValue },
  });
  return ok;
}

/**
 * Send a sample alert to a channel right away (outside the outbox). A
 * successful test marks webhook and Telegram channels verified. An unverified
 * email channel gets a verification code instead.
 */
export async function sendTestMessage(channel: DnaChannel): Promise<{ sent: true } | { sent: false; verificationSent: true }> {
  if (channel.kind === "EMAIL" && !channel.verifiedAt) {
    await sendEmailVerification(channel);
    return { sent: false, verificationSent: true };
  }
  const now = new Date();
  const sample: AlertWithWatch = {
    id: "test",
    workspaceId: channel.workspaceId,
    watchId: "test",
    chainId: DEMO_CHAIN_ID,
    address: "0x000000000000000000000000000000000000dead",
    kind: "LARGE_TX",
    dedupeKey: "test",
    title: "Test notification",
    body: "This is a test message from Wallet DNA. Watchlist alerts for this workspace will arrive like this.",
    severity: "info",
    txHash: null,
    token: null,
    occurredAt: now,
    createdAt: now,
    readAt: null,
    watch: { label: "Test wallet" },
  };
  try {
    await sendToChannel(channel, sample, `test_${now.getTime()}`, "test");
  } catch (e) {
    await prisma.dnaChannel.update({ where: { id: channel.id }, data: { lastError: (e as Error).message.slice(0, 300), lastErrorAt: now } });
    throw e;
  }
  await prisma.dnaChannel.update({ where: { id: channel.id }, data: { verifiedAt: channel.verifiedAt ?? now, lastSuccessAt: now, lastError: null } });
  return { sent: true };
}

// ───────────────────────────── listing

export async function listChannels(workspaceId: string) {
  const plan = await effectivePlan(workspaceId);
  const [channels, counts, live] = await Promise.all([
    prisma.dnaChannel.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } }),
    prisma.dnaDelivery.groupBy({ by: ["channelId", "status"], where: { channel: { workspaceId } }, _count: { _all: true } }),
    liveWebhookIds(workspaceId, plan),
  ]);
  const full = can(plan, "alertDelivery");
  return channels.map((c) => {
    const n = (s: string) => counts.find((x) => x.channelId === c.id && x.status === s)?._count._all ?? 0;
    const cfg = c.config as Record<string, unknown>;
    return {
      id: c.id,
      kind: c.kind,
      name: c.name,
      target: (c.kind === "WEBHOOK" ? cfg.url : c.kind === "TELEGRAM" ? cfg.chatId : cfg.to) as string,
      enabled: c.enabled,
      minSeverity: c.minSeverity,
      kinds: c.kinds,
      verifiedAt: c.verifiedAt,
      verificationPending: c.kind === "EMAIL" && !c.verifiedAt && Boolean(cfg.verify),
      lastError: c.lastError,
      lastErrorAt: c.lastErrorAt,
      lastSuccessAt: c.lastSuccessAt,
      createdAt: c.createdAt,
      /** live: delivers live-network and demo alerts; demo-only: Free plan, delivers demo alerts only. */
      scope: full || (c.kind === "WEBHOOK" && live.has(c.id)) ? ("live" as const) : ("demo-only" as const),
      counts: { pending: n("PENDING"), sent: n("SENT"), failed: n("FAILED") },
    };
  });
}

export function deliveryStatus() {
  const cfg = dnaConfig();
  const sender = emailSender(dnaConfig());
  return { telegram: Boolean(cfg.DNA_TELEGRAM_BOT_TOKEN), email: sender.delivers, emailDevLog: !sender.delivers && process.env.NODE_ENV !== "production", webhookHttpsOnly: process.env.NODE_ENV === "production" };
}
