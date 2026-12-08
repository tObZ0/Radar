import { createHmac, timingSafeEqual } from "node:crypto";
import { Prisma, prisma, type DnaPlan } from "@radar/db";
import type { DnaConfig } from "./config";

/**
 * Stripe billing over Stripe's REST API (plain fetch, no SDK).
 *
 * Card data never reaches this server: customers pay on Stripe-hosted Checkout
 * and manage their subscription in the Stripe-hosted Billing Portal. This
 * module only creates those sessions and applies webhook events to
 * `DnaSubscription` (provider ids, status, period end).
 */

export const STRIPE_API = "https://api.stripe.com/v1";
/** Maximum accepted age (and clock skew) of a webhook signature timestamp, in seconds. */
export const STRIPE_SIGNATURE_TOLERANCE_SEC = 300;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface StripeSettings {
  secretKey: string;
  webhookSecret: string;
  pricePro: string;
  appUrl: string;
}

export class BillingError extends Error {
  constructor(
    public code: "NOT_CONFIGURED" | "NO_CUSTOMER" | "ALREADY_SUBSCRIBED" | "PROVIDER_ERROR" | "BAD_SIGNATURE" | "BAD_PAYLOAD",
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export function stripeSettings(cfg: Pick<DnaConfig, "STRIPE_SECRET_KEY" | "STRIPE_WEBHOOK_SECRET" | "STRIPE_PRICE_PRO" | "DNA_APP_URL">): StripeSettings | null {
  if (!cfg.STRIPE_SECRET_KEY || !cfg.STRIPE_WEBHOOK_SECRET || !cfg.STRIPE_PRICE_PRO || !cfg.DNA_APP_URL) return null;
  return { secretKey: cfg.STRIPE_SECRET_KEY, webhookSecret: cfg.STRIPE_WEBHOOK_SECRET, pricePro: cfg.STRIPE_PRICE_PRO, appUrl: cfg.DNA_APP_URL.replace(/\/+$/, "") };
}

/* ── Signature verification ─────────────────────────────────────────── */

/** Build a `Stripe-Signature` header value (used by tests and local tooling). */
export function signStripePayload(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const sig = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

/**
 * Verify a `Stripe-Signature` header: HMAC-SHA256 of `${t}.${rawBody}` with the
 * endpoint secret, compared in constant time against every `v1` entry, with a
 * timestamp tolerance of five minutes. Throws BillingError("BAD_SIGNATURE").
 */
export function verifyStripeSignature(rawBody: string, header: string | null | undefined, secret: string, nowSec = Math.floor(Date.now() / 1000), toleranceSec = STRIPE_SIGNATURE_TOLERANCE_SEC): void {
  if (!header) throw new BillingError("BAD_SIGNATURE", "Missing Stripe-Signature header");
  let t: number | null = null;
  const v1: string[] = [];
  for (const part of header.split(",")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === "t" && /^\d{1,12}$/.test(v)) t = Number(v);
    else if (k === "v1" && /^[0-9a-f]{64}$/i.test(v)) v1.push(v.toLowerCase());
  }
  if (t === null || v1.length === 0) throw new BillingError("BAD_SIGNATURE", "Malformed Stripe-Signature header");
  if (Math.abs(nowSec - t) > toleranceSec) throw new BillingError("BAD_SIGNATURE", "Stripe-Signature timestamp is outside the tolerance window");
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${rawBody}`, "utf8").digest("hex"), "utf8");
  let match = false;
  for (const s of v1) {
    const got = Buffer.from(s, "utf8");
    // Every candidate is compared (no early exit); lengths are fixed at 64 by the regex above.
    if (got.length === expected.length && timingSafeEqual(got, expected)) match = true;
  }
  if (!match) throw new BillingError("BAD_SIGNATURE", "Stripe-Signature does not match");
}

/* ── REST client ────────────────────────────────────────────────────── */

/** Encode nested params the way Stripe expects (`a[b][0]=c`). */
export function formEncode(params: Record<string, unknown>): string {
  const out = new URLSearchParams();
  const walk = (prefix: string, v: unknown) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => walk(`${prefix}[${i}]`, x));
    else if (typeof v === "object") for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(`${prefix}[${k}]`, x);
    else out.append(prefix, String(v));
  };
  for (const [k, v] of Object.entries(params)) walk(k, v);
  return out.toString();
}

async function stripeRequest<T>(s: StripeSettings, fetchImpl: FetchLike, method: "GET" | "POST", path: string, params?: Record<string, unknown>): Promise<T> {
  const body = params ? formEncode(params) : undefined;
  let res: Response;
  try {
    res = await fetchImpl(`${STRIPE_API}${path}${method === "GET" && body ? `?${body}` : ""}`, {
      method,
      headers: { authorization: `Bearer ${s.secretKey}`, ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      body: method === "POST" ? body : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new BillingError("PROVIDER_ERROR", `Stripe request failed: ${(e as Error).message}`, 502);
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new BillingError("PROVIDER_ERROR", `Stripe returned a non-JSON response (${res.status})`, 502);
  }
  if (!res.ok) {
    const msg = (json as { error?: { message?: string } })?.error?.message ?? `HTTP ${res.status}`;
    throw new BillingError("PROVIDER_ERROR", `Stripe error: ${msg}`, 502);
  }
  return json as T;
}

/* ── Stripe object shapes (only the fields used) ────────────────────── */

export interface StripeSubscription {
  id: string;
  object: "subscription";
  customer: string | { id: string };
  status: string;
  cancel_at_period_end?: boolean;
  /** Present on API versions before 2025-03-31; later versions carry it per item. */
  current_period_end?: number | null;
  trial_end?: number | null;
  metadata?: Record<string, string> | null;
  items?: { data?: { price?: { id?: string } | null; current_period_end?: number | null }[] };
}

interface StripeCheckoutSession {
  id: string;
  object: "checkout.session";
  url?: string | null;
  mode?: string;
  client_reference_id?: string | null;
  customer?: string | { id: string } | null;
  subscription?: string | { id: string } | null;
  metadata?: Record<string, string> | null;
}

interface StripeInvoice {
  id: string;
  object: "invoice";
  customer?: string | { id: string } | null;
  subscription?: string | { id: string } | null;
  parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null;
}

export interface StripeEvent {
  id: string;
  type: string;
  created: number;
  data: { object: Record<string, unknown> };
}

const idOf = (v: string | { id: string } | null | undefined) => (v == null ? null : typeof v === "string" ? v : v.id);

/* ── Provider ───────────────────────────────────────────────────────── */

export function createStripeProvider(s: StripeSettings, fetchImpl: FetchLike = (i, init) => fetch(i, init)) {
  const retrieveSubscription = (id: string) => stripeRequest<StripeSubscription>(s, fetchImpl, "GET", `/subscriptions/${encodeURIComponent(id)}`);
  return {
    name: "stripe" as const,

    async createCheckout(workspaceId: string, plan: "PRO"): Promise<{ url: string }> {
      if (plan !== "PRO") throw new BillingError("BAD_PAYLOAD", "Unknown plan");
      const sub = await prisma.dnaSubscription.findUnique({ where: { workspaceId } });
      if (sub?.stripeSubscriptionId && LIVE_STATUSES.has(sub.status)) throw new BillingError("ALREADY_SUBSCRIBED", "This workspace already has a subscription. Use Manage billing to change it.", 409);
      const session = await stripeRequest<StripeCheckoutSession>(s, fetchImpl, "POST", "/checkout/sessions", {
        mode: "subscription",
        line_items: [{ price: s.pricePro, quantity: 1 }],
        client_reference_id: workspaceId,
        ...(sub?.stripeCustomerId ? { customer: sub.stripeCustomerId } : {}),
        metadata: { workspaceId },
        subscription_data: { metadata: { workspaceId } },
        success_url: `${s.appUrl}/settings?billing=success`,
        cancel_url: `${s.appUrl}/settings?billing=cancel`,
      });
      if (!session.url) throw new BillingError("PROVIDER_ERROR", "Stripe did not return a Checkout URL", 502);
      return { url: session.url };
    },

    async createPortal(workspaceId: string): Promise<{ url: string }> {
      const sub = await prisma.dnaSubscription.findUnique({ where: { workspaceId } });
      if (!sub?.stripeCustomerId) throw new BillingError("NO_CUSTOMER", "This workspace has no billing account yet.", 409);
      const session = await stripeRequest<{ url?: string }>(s, fetchImpl, "POST", "/billing_portal/sessions", { customer: sub.stripeCustomerId, return_url: `${s.appUrl}/settings` });
      if (!session.url) throw new BillingError("PROVIDER_ERROR", "Stripe did not return a Billing Portal URL", 502);
      return { url: session.url };
    },

    retrieveSubscription,

    /** Verify, parse and apply a webhook delivery. */
    async handleWebhook(rawBody: string, signature: string | null, nowSec?: number) {
      verifyStripeSignature(rawBody, signature, s.webhookSecret, nowSec);
      let event: StripeEvent;
      try {
        event = JSON.parse(rawBody) as StripeEvent;
      } catch {
        throw new BillingError("BAD_PAYLOAD", "Webhook body is not JSON");
      }
      if (!event || typeof event.id !== "string" || typeof event.type !== "string" || typeof event.created !== "number" || typeof event.data?.object !== "object") throw new BillingError("BAD_PAYLOAD", "Webhook body is not a Stripe event");
      return applyStripeEvent(event, { pricePro: s.pricePro, retrieveSubscription });
    },
  };
}

export type StripeProvider = ReturnType<typeof createStripeProvider>;

/* ── Event handling ─────────────────────────────────────────────────── */

/** Statuses of a subscription that still exists at Stripe (checkout is refused, the portal is offered). */
const LIVE_STATUSES = new Set(["trialing", "active", "past_due", "unpaid", "paused", "incomplete"]);
const TERMINAL_STATUSES = new Set(["canceled", "incomplete_expired"]);
/**
 * Tie-break for events created in the same second (Stripe timestamps have
 * one-second resolution): a later lifecycle stage wins. A terminal status is
 * never left for the same subscription id, because Stripe cannot revive it.
 */
const STATUS_RANK: Record<string, number> = { incomplete: 0, trialing: 1, active: 2, past_due: 3, unpaid: 3, paused: 3, incomplete_expired: 4, canceled: 4 };

export const HANDLED_EVENTS = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "invoice.payment_failed"] as const;

export type ApplyResult = { status: "processed" | "duplicate" | "ignored" | "stale"; reason?: string; workspaceId?: string };

interface ApplyDeps {
  pricePro: string;
  retrieveSubscription?: (id: string) => Promise<StripeSubscription>;
}

function periodEnd(sub: StripeSubscription): Date | null {
  const itemEnds = (sub.items?.data ?? []).map((i) => i.current_period_end).filter((x): x is number => typeof x === "number");
  const sec = sub.current_period_end ?? (itemEnds.length ? Math.max(...itemEnds) : null) ?? (sub.status === "trialing" ? sub.trial_end ?? null : null);
  return typeof sec === "number" ? new Date(sec * 1000) : null;
}

function planOf(sub: StripeSubscription, pricePro: string): DnaPlan {
  return (sub.items?.data ?? []).some((i) => i.price?.id === pricePro) ? "PRO" : "FREE";
}

async function workspaceExists(id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  return (await prisma.dnaWorkspace.findUnique({ where: { id }, select: { id: true } }))?.id ?? null;
}

async function workspaceForSubscription(sub: StripeSubscription): Promise<string | null> {
  const bySub = await prisma.dnaSubscription.findUnique({ where: { stripeSubscriptionId: sub.id }, select: { workspaceId: true } });
  if (bySub) return bySub.workspaceId;
  const fromMeta = await workspaceExists(sub.metadata?.workspaceId);
  if (fromMeta) return fromMeta;
  const customer = idOf(sub.customer);
  if (customer) {
    const byCustomer = await prisma.dnaSubscription.findUnique({ where: { stripeCustomerId: customer }, select: { workspaceId: true } });
    if (byCustomer) return byCustomer.workspaceId;
  }
  return null;
}

type Tx = Prisma.TransactionClient;

/**
 * Apply a subscription snapshot carried by (or fetched for) an event, unless it
 * is older than what is already stored.
 */
/** Serialise concurrent events for one workspace (row lock until the transaction ends). */
const lockSubscription = (tx: Tx, workspaceId: string) => tx.$queryRaw`SELECT 1 FROM "DnaSubscription" WHERE "workspaceId" = ${workspaceId} FOR UPDATE`;

async function applySubscription(tx: Tx, workspaceId: string, sub: StripeSubscription, eventAt: Date, pricePro: string): Promise<ApplyResult> {
  await lockSubscription(tx, workspaceId);
  const cur = await tx.dnaSubscription.findUnique({ where: { workspaceId } });
  const customer = idOf(sub.customer);
  if (cur?.stripeSubscriptionId && cur.stripeSubscriptionId !== sub.id) {
    // A different subscription than the one on record: an old subscription's
    // late events must not overwrite a newer live one.
    if (TERMINAL_STATUSES.has(sub.status)) return { status: "stale", reason: "event for a replaced subscription", workspaceId };
    if (!TERMINAL_STATUSES.has(cur.status) && cur.providerEventAt && eventAt < cur.providerEventAt) return { status: "stale", reason: "older event for another subscription", workspaceId };
  } else if (cur?.stripeSubscriptionId === sub.id && cur.providerEventAt) {
    if (eventAt < cur.providerEventAt) return { status: "stale", reason: "older than stored state", workspaceId };
    if (TERMINAL_STATUSES.has(cur.status) && !TERMINAL_STATUSES.has(sub.status)) return { status: "stale", reason: "subscription already ended", workspaceId };
    if (eventAt.getTime() === cur.providerEventAt.getTime() && (STATUS_RANK[sub.status] ?? 0) < (STATUS_RANK[cur.status] ?? 0)) return { status: "stale", reason: "same-second event with an earlier status", workspaceId };
  }
  const data = {
    plan: planOf(sub, pricePro),
    status: sub.status,
    provider: "stripe",
    externalId: sub.id,
    stripeSubscriptionId: sub.id,
    ...(customer ? { stripeCustomerId: customer } : {}),
    currentPeriodEnd: periodEnd(sub),
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    providerEventAt: eventAt,
  };
  // Ids are unique: detach them from any other workspace row first (e.g. a re-used customer).
  await tx.dnaSubscription.updateMany({ where: { workspaceId: { not: workspaceId }, OR: [{ stripeSubscriptionId: sub.id }, ...(customer ? [{ stripeCustomerId: customer }] : [])] }, data: { stripeSubscriptionId: null, ...(customer ? { stripeCustomerId: null } : {}) } });
  await tx.dnaSubscription.upsert({ where: { workspaceId }, create: { workspaceId, ...data }, update: data });
  return { status: "processed", workspaceId };
}

/**
 * Apply a verified Stripe event. Idempotent: the event id is recorded in the
 * same transaction as its effect, so a replay (or a concurrent duplicate
 * delivery) changes nothing and reports "duplicate".
 */
export async function applyStripeEvent(event: StripeEvent, deps: ApplyDeps): Promise<ApplyResult> {
  if (await prisma.dnaBillingEvent.findUnique({ where: { id: event.id }, select: { id: true } })) return { status: "duplicate" };
  const eventAt = new Date(event.created * 1000);
  const obj = event.data.object;

  // Work out the effect (including any network call) before opening the transaction.
  let effect: ((tx: Tx) => Promise<ApplyResult>) | null = null;
  let ignored: ApplyResult = { status: "ignored", reason: `unhandled event type ${event.type}` };

  if (event.type === "checkout.session.completed") {
    const cs = obj as unknown as StripeCheckoutSession;
    const workspaceId = (await workspaceExists(cs.client_reference_id)) ?? (await workspaceExists(cs.metadata?.workspaceId));
    const subId = idOf(cs.subscription);
    const customer = idOf(cs.customer);
    if (cs.mode !== "subscription" || !subId) ignored = { status: "ignored", reason: "not a subscription checkout" };
    else if (!workspaceId) ignored = { status: "ignored", reason: "unknown workspace" };
    else {
      const sub = deps.retrieveSubscription ? await deps.retrieveSubscription(subId) : null;
      effect = async (tx) => {
        if (sub) return applySubscription(tx, workspaceId, sub, eventAt, deps.pricePro);
        // Without the subscription object, link the ids; the subscription events carry the state.
        const link = { provider: "stripe", stripeSubscriptionId: subId, externalId: subId, ...(customer ? { stripeCustomerId: customer } : {}) };
        await tx.dnaSubscription.upsert({ where: { workspaceId }, create: { workspaceId, ...link }, update: link });
        return { status: "processed", workspaceId };
      };
    }
  } else if (event.type.startsWith("customer.subscription.") && ["created", "updated", "deleted"].includes(event.type.slice("customer.subscription.".length))) {
    const sub = obj as unknown as StripeSubscription;
    const workspaceId = await workspaceForSubscription(sub);
    if (!workspaceId) ignored = { status: "ignored", reason: "subscription not linked to a workspace" };
    else {
      // A deleted subscription is canceled whatever status the payload carries.
      const snapshot = event.type === "customer.subscription.deleted" ? { ...sub, status: "canceled" } : sub;
      effect = (tx) => applySubscription(tx, workspaceId, snapshot, eventAt, deps.pricePro);
    }
  } else if (event.type === "invoice.payment_failed") {
    const inv = obj as unknown as StripeInvoice;
    const subId = idOf(inv.parent?.subscription_details?.subscription) ?? idOf(inv.subscription);
    const row = subId ? await prisma.dnaSubscription.findUnique({ where: { stripeSubscriptionId: subId } }) : null;
    if (!row) ignored = { status: "ignored", reason: "invoice not linked to a known subscription" };
    else
      effect = async (tx) => {
        await lockSubscription(tx, row.workspaceId);
        const cur = await tx.dnaSubscription.findUniqueOrThrow({ where: { id: row.id } });
        if (cur.providerEventAt && eventAt < cur.providerEventAt) return { status: "stale", reason: "older than stored state", workspaceId: cur.workspaceId };
        if (cur.status !== "active" && cur.status !== "trialing") return { status: "ignored", reason: `subscription is ${cur.status}`, workspaceId: cur.workspaceId };
        await tx.dnaSubscription.update({ where: { id: cur.id }, data: { status: "past_due", providerEventAt: eventAt } });
        return { status: "processed", workspaceId: cur.workspaceId };
      };
  }

  return prisma.$transaction(async (tx) => {
    // INSERT … ON CONFLICT DO NOTHING: a concurrent delivery of the same event waits for the
    // first transaction and then inserts nothing, so its effect is never applied twice.
    const { count } = await tx.dnaBillingEvent.createMany({ data: [{ id: event.id, provider: "stripe", type: event.type, createdAt: eventAt }], skipDuplicates: true });
    if (count === 0) return { status: "duplicate" } satisfies ApplyResult;
    return effect ? effect(tx) : ignored;
  });
}
