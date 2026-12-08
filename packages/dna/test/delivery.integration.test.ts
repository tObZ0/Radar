import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL ??= "postgresql://radar:radar@localhost:5432/radar";
process.env.DNA_JOB_MODE = "inline";
// Test-only escape hatch so the local webhook server (127.0.0.1) is reachable. Refused in production.
process.env.DNA_WEBHOOK_ALLOW_LOOPBACK = "true";
process.env.DNA_TELEGRAM_BOT_TOKEN = "123456:TEST_TOKEN_abcdefghijklmnopqrstuvwxyz";
process.env.RESEND_API_KEY = "re_test_key";
process.env.DNA_EMAIL_FROM = "Wallet DNA <alerts@example.com>";
process.env.DNA_APP_URL = "https://dna.example.com";

const { prisma } = await import("@radar/db");
const S = await import("../src/server/index");
const { DEMO_WALLETS, DEMO_NETWORK } = await import("../src/index");

const lead = DEMO_WALLETS[0]!.address;
const ETH = 1;

// ───────────────────────── local webhook target
interface Hit {
  path: string;
  body: string;
  headers: http.IncomingHttpHeaders;
}
const hits: Hit[] = [];
let mode: Record<string, number[]> = {}; // path -> queue of status codes (default 200)
let server: http.Server;
let base = "";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      hits.push({ path: req.url ?? "", body, headers: req.headers });
      const status = mode[req.url ?? ""]?.shift() ?? 200;
      res.writeHead(status, status >= 300 && status < 400 ? { location: "http://10.0.0.1/" } : {});
      res.end(status >= 400 ? "error from test server" : "ok");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await prisma.dnaWorkspace.deleteMany({ where: { tokenHash: { startsWith: "dlvtest-" } } });
});

afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await prisma.dnaWorkspace.deleteMany({ where: { tokenHash: { startsWith: "dlvtest-" } } });
});

beforeEach(() => {
  hits.length = 0;
  mode = {};
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// Prefix must not start with "test-": server.integration.test.ts deletes those workspaces while running in parallel.
let seq = 0;
async function workspace(plan: "FREE" | "PRO") {
  return prisma.dnaWorkspace.create({ data: { tokenHash: `dlvtest-${Date.now()}-${seq++}`, plan } });
}
async function alertFor(workspaceId: string, chainId: number, over: Partial<{ severity: string; kind: string }> = {}) {
  const watch = await prisma.dnaWatch.upsert({ where: { workspaceId_chainId_address: { workspaceId, chainId, address: lead } }, create: { workspaceId, chainId, address: lead, label: "Lead" }, update: {} });
  return prisma.dnaAlert.create({
    data: { workspaceId, watchId: watch.id, chainId, address: lead, kind: over.kind ?? "LARGE_TX", dedupeKey: `k${seq++}`, title: "Large buy: $50,000 PEPE", body: "Bought 1.0e9 PEPE for $50,000.", severity: over.severity ?? "high", txHash: "0x" + "ab".repeat(32), occurredAt: new Date() },
  });
}
/** Make every pending delivery due now (skips the backoff wait). */
const makeDue = () => prisma.dnaDelivery.updateMany({ where: { status: "PENDING" }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
/** One worker tick: enqueue, claim due rows, send. */
async function run() {
  return S.processDeliveries({ limit: 100 });
}

describe("channel creation", () => {
  it("rejects private targets and returns the secret once", async () => {
    const ws = await workspace("PRO");
    await expect(S.createChannel(ws.id, { kind: "WEBHOOK", name: "x", target: "http://10.0.0.1/hook" })).rejects.toMatchObject({ code: "UNSAFE_URL" });
    await expect(S.createChannel(ws.id, { kind: "WEBHOOK", name: "x", target: "http://169.254.169.254/latest" })).rejects.toMatchObject({ code: "UNSAFE_URL" });
    await expect(S.createChannel(ws.id, { kind: "TELEGRAM", name: "t", target: "not a chat" })).rejects.toMatchObject({ code: "INVALID_TARGET" });
    const { channel, secret } = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "Local", target: `${base}/hook` });
    expect(secret).toMatch(/^whsec_/);
    const listed = await S.listChannels(ws.id);
    expect(listed[0]).toMatchObject({ id: channel.id, target: `${base}/hook`, scope: "live" });
    expect(JSON.stringify(listed)).not.toContain(secret!);
  });

  it("limits the Free plan to one webhook", async () => {
    const ws = await workspace("FREE");
    await S.createChannel(ws.id, { kind: "WEBHOOK", name: "a", target: `${base}/a` });
    await expect(S.createChannel(ws.id, { kind: "WEBHOOK", name: "b", target: `${base}/b` })).rejects.toMatchObject({ code: "PLAN_REQUIRED", status: 402 });
  });
});

describe("outbox", () => {
  it("enqueues once per alert and channel, signs the payload and sends it exactly once", async () => {
    const ws = await workspace("PRO");
    const { channel, secret } = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "Local", target: `${base}/ok` });
    const alert = await alertFor(ws.id, ETH);
    expect(await S.enqueueDeliveries({ workspaceId: ws.id })).toBe(1);
    expect(await S.enqueueDeliveries({ workspaceId: ws.id })).toBe(0);
    // two workers racing: the lease guarantees one send
    await Promise.all([run(), run()]);
    const mine = hits.filter((h) => h.path === "/ok");
    expect(mine).toHaveLength(1);
    const h = mine[0]!;
    expect(S.verifySignature(secret!, h.body, String(h.headers["x-dna-signature"]))).toBe(true);
    const payload = JSON.parse(h.body);
    expect(payload).toMatchObject({ type: "dna.alert", demo: false, alert: { id: alert.id, kind: "LARGE_TX", severity: "high" }, wallet: { address: lead, label: "Lead" }, network: { slug: "ethereum", chainId: 1 }, link: `https://dna.example.com/wallet/ethereum/${lead}` });
    const d = await prisma.dnaDelivery.findUniqueOrThrow({ where: { alertId_channelId: { alertId: alert.id, channelId: channel.id } } });
    expect(d).toMatchObject({ status: "SENT", attempts: 1 });
    expect(h.headers["x-dna-delivery"]).toBe(d.id);
    // idempotent: re-running neither re-enqueues nor re-sends
    await run();
    expect(hits.filter((x) => x.path === "/ok")).toHaveLength(1);
    expect((await S.listChannels(ws.id))[0]!.counts).toEqual({ pending: 0, sent: 1, failed: 0 });
  });

  it("respects severity filters and does not backfill alerts older than the channel", async () => {
    const ws = await workspace("PRO");
    const old = await alertFor(ws.id, ETH);
    await prisma.dnaAlert.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 60_000) } });
    const { channel } = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "High", target: `${base}/high`, minSeverity: "high" });
    await alertFor(ws.id, ETH, { severity: "info", kind: "NEW_COUNTERPARTY" });
    const high = await alertFor(ws.id, ETH, { severity: "high" });
    await S.enqueueDeliveries({ workspaceId: ws.id });
    const rows = await prisma.dnaDelivery.findMany({ where: { channelId: channel.id } });
    expect(rows.map((r) => r.alertId)).toEqual([high.id]);
  });

  it("retries with exponential backoff, then succeeds", async () => {
    const ws = await workspace("PRO");
    const { channel } = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "Flaky", target: `${base}/flaky` });
    mode["/flaky"] = [500, 503];
    await alertFor(ws.id, ETH);
    const t0 = Date.now();
    await run();
    let d = await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: channel.id } });
    expect(d).toMatchObject({ status: "PENDING", attempts: 1 });
    expect(d.lastError).toMatch(/500/);
    expect(d.nextAttemptAt.getTime() - t0).toBeGreaterThanOrEqual(29_000);
    expect(d.nextAttemptAt.getTime() - t0).toBeLessThan(40_000);
    // not due yet: nothing is sent
    await run();
    expect(hits.filter((h) => h.path === "/flaky")).toHaveLength(1);
    await makeDue();
    const t1 = Date.now();
    await run();
    d = await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: channel.id } });
    expect(d).toMatchObject({ status: "PENDING", attempts: 2 });
    expect(d.nextAttemptAt.getTime() - t1).toBeGreaterThanOrEqual(119_000);
    await makeDue();
    await run();
    d = await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: channel.id } });
    expect(d).toMatchObject({ status: "SENT", attempts: 3, lastError: null });
    expect(hits.filter((h) => h.path === "/flaky")).toHaveLength(3);
    const ch = await prisma.dnaChannel.findUniqueOrThrow({ where: { id: channel.id } });
    expect(ch.lastSuccessAt).not.toBeNull();
  });

  it("gives up after the maximum number of attempts", async () => {
    const ws = await workspace("PRO");
    const { channel } = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "Down", target: `${base}/down` });
    mode["/down"] = Array(20).fill(500);
    await alertFor(ws.id, ETH);
    const max = S.dnaConfig().DNA_DELIVERY_MAX_ATTEMPTS;
    for (let i = 0; i < max + 2; i++) {
      await makeDue();
      await run();
    }
    const d = await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: channel.id } });
    expect(d).toMatchObject({ status: "FAILED", attempts: max });
    expect(hits.filter((h) => h.path === "/down")).toHaveLength(max);
    const listed = (await S.listChannels(ws.id))[0]!;
    expect(listed.counts.failed).toBe(1);
    expect(listed.lastError).toMatch(/500/);
  });

  it("fails permanently on 4xx and on redirects without retrying", async () => {
    const ws = await workspace("PRO");
    const a = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "Gone", target: `${base}/gone` });
    const r = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "Redir", target: `${base}/redir` });
    mode["/gone"] = [410];
    mode["/redir"] = [302];
    await alertFor(ws.id, ETH);
    await run();
    expect(await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: a.channel.id } })).toMatchObject({ status: "FAILED", attempts: 1 });
    const rd = await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: r.channel.id } });
    expect(rd).toMatchObject({ status: "FAILED", attempts: 1 });
    expect(rd.lastError).toMatch(/redirects are not followed/);
    expect(hits.filter((h) => h.path === "/redir")).toHaveLength(1); // the redirect target was never contacted
  });

  it("fills the outbox from checkWatch as soon as alerts are created", async () => {
    const ws = await workspace("PRO");
    const { channel } = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "Watch", target: `${base}/watch` });
    const w = await prisma.dnaWatch.create({ data: { workspaceId: ws.id, chainId: DEMO_NETWORK.chainId, address: lead } });
    await S.checkWatch(w.id);
    const watch = await prisma.dnaWatch.findUniqueOrThrow({ where: { id: w.id } });
    const snap = watch.lastSnapshot as { tradeIds: string[] };
    await prisma.dnaWatch.update({ where: { id: w.id }, data: { lastSnapshot: { ...snap, tradeIds: snap.tradeIds.slice(0, -6) } } });
    const r = await S.checkWatch(w.id);
    expect(r.created).toBeGreaterThan(0);
    expect(await prisma.dnaDelivery.count({ where: { channelId: channel.id } })).toBe(r.created);
    await run();
    const sent = hits.filter((h) => h.path === "/watch").map((h) => JSON.parse(h.body));
    expect(sent).toHaveLength(r.created);
    expect(sent.every((p) => p.demo === true && p.network.slug === "demo")).toBe(true);
  });
});

describe("plan gate", () => {
  it("Free: the webhook delivers everything; Telegram delivers demo alerts only, marked [DEMO]", async () => {
    const sent: { chat_id: string; text: string; parse_mode?: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        expect(url).toMatch(/^https:\/\/api\.telegram\.org\/bot123456:/);
        sent.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );
    const ws = await workspace("FREE");
    const hook = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "Free hook", target: `${base}/free` });
    const tg = await S.createChannel(ws.id, { kind: "TELEGRAM", name: "TG", target: "-1001234567890" });
    const live = await alertFor(ws.id, ETH);
    const demo = await alertFor(ws.id, DEMO_NETWORK.chainId);
    await S.enqueueDeliveries({ workspaceId: ws.id });
    const tgRows = await prisma.dnaDelivery.findMany({ where: { channelId: tg.channel.id } });
    expect(tgRows.map((r) => r.alertId)).toEqual([demo.id]);
    expect((await prisma.dnaDelivery.findMany({ where: { channelId: hook.channel.id } })).map((r) => r.alertId).sort()).toEqual([live.id, demo.id].sort());
    await run();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.chat_id).toBe("-1001234567890");
    expect(sent[0]!.parse_mode).toBeUndefined();
    expect(sent[0]!.text.startsWith("[DEMO] ")).toBe(true);
    expect(sent[0]!.text).toContain("Demo network (synthetic data");
    const listed = await S.listChannels(ws.id);
    expect(listed.find((c) => c.id === tg.channel.id)!.scope).toBe("demo-only");
    expect(listed.find((c) => c.id === hook.channel.id)!.scope).toBe("live");
    const demoPayload = hits.filter((h) => h.path === "/free").map((h) => JSON.parse(h.body)).find((p) => p.alert.id === demo.id);
    expect(demoPayload.demo).toBe(true);
  });
});

describe("telegram and email", () => {
  it("treats Telegram 'chat not found' as permanent and does not leak the bot token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, description: "Bad Request: chat not found" }), { status: 400 })));
    const ws = await workspace("PRO");
    const tg = await S.createChannel(ws.id, { kind: "TELEGRAM", name: "TG", target: "42" });
    await alertFor(ws.id, ETH);
    await run();
    const d = await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: tg.channel.id } });
    expect(d.status).toBe("FAILED");
    expect(d.lastError).toMatch(/chat not found/);
    expect(d.lastError).not.toContain("TEST_TOKEN");
  });

  it("verifies an email address with a code before delivering through Resend", async () => {
    const mails: { from: string; to: string[]; subject: string; text: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        expect(url).toBe("https://api.resend.com/emails");
        expect((init.headers as Record<string, string>).authorization).toBe("Bearer re_test_key");
        mails.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ id: `em_${mails.length}` }), { status: 200 });
      }),
    );
    const ws = await workspace("PRO");
    const { channel } = await S.createChannel(ws.id, { kind: "EMAIL", name: "Me", target: "Me@Example.com" });
    await alertFor(ws.id, ETH);
    // unverified: nothing is enqueued
    expect(await S.enqueueDeliveries({ workspaceId: ws.id })).toBe(0);
    await S.sendEmailVerification(channel);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.to).toEqual(["me@example.com"]);
    const code = /code is (\d{6})/.exec(mails[0]!.text)![1]!;
    const fresh = await prisma.dnaChannel.findUniqueOrThrow({ where: { id: channel.id } });
    expect(await S.verifyEmailChannel(fresh, code === "000000" ? "111111" : "000000")).toBe(false);
    expect(await S.verifyEmailChannel(await prisma.dnaChannel.findUniqueOrThrow({ where: { id: channel.id } }), code)).toBe(true);
    // alerts created before verification but after the channel was added are delivered
    expect(await S.enqueueDeliveries({ workspaceId: ws.id })).toBe(1);
    await run();
    expect(mails).toHaveLength(2);
    expect(mails[1]!.subject).toBe("Large buy: $50,000 PEPE");
    expect(mails[1]!.text).toContain(`https://dna.example.com/wallet/ethereum/${lead}`);
    expect(await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: channel.id } })).toMatchObject({ status: "SENT" });
  });

  it("never reports an email as sent when email delivery is not configured", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const ws = await workspace("PRO");
    const { channel } = await S.createChannel(ws.id, { kind: "EMAIL", name: "Me", target: "me@example.com" });
    await prisma.dnaChannel.update({ where: { id: channel.id }, data: { verifiedAt: new Date() } });
    await alertFor(ws.id, ETH);
    const saved = { key: process.env.RESEND_API_KEY };
    delete process.env.RESEND_API_KEY;
    S.resetConfigCache();
    try {
      await run();
      const d = await prisma.dnaDelivery.findFirstOrThrow({ where: { channelId: channel.id } });
      expect(d.status).toBe("FAILED");
      expect(d.lastError).toMatch(/not configured/);
      expect(fetchSpy).not.toHaveBeenCalled();
      await expect(S.sendTestMessage(await prisma.dnaChannel.findUniqueOrThrow({ where: { id: channel.id } }))).rejects.toThrow(/not configured/);
    } finally {
      process.env.RESEND_API_KEY = saved.key;
      S.resetConfigCache();
    }
  });
});

describe("test messages", () => {
  it("sends a signed test payload and marks the webhook verified; records errors", async () => {
    const ws = await workspace("PRO");
    const { channel, secret } = await S.createChannel(ws.id, { kind: "WEBHOOK", name: "T", target: `${base}/test` });
    expect(await S.sendTestMessage(channel)).toEqual({ sent: true });
    const h = hits.find((x) => x.path === "/test")!;
    expect(h.headers["x-dna-event"]).toBe("test");
    expect(S.verifySignature(secret!, h.body, String(h.headers["x-dna-signature"]))).toBe(true);
    expect(JSON.parse(h.body).type).toBe("dna.test");
    expect((await prisma.dnaChannel.findUniqueOrThrow({ where: { id: channel.id } })).verifiedAt).not.toBeNull();
    mode["/test"] = [500];
    await expect(S.sendTestMessage(channel)).rejects.toThrow(/500/);
    expect((await prisma.dnaChannel.findUniqueOrThrow({ where: { id: channel.id } })).lastError).toMatch(/500/);
    // tests never create outbox rows
    expect(await prisma.dnaDelivery.count({ where: { channelId: channel.id } })).toBe(0);
  });
});
