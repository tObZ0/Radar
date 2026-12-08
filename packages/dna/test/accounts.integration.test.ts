import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.DATABASE_URL ??= "postgresql://radar:radar@localhost:5432/radar";
process.env.DNA_AUTH_MAX_PER_EMAIL = "3";
process.env.DNA_AUTH_TOKEN_TTL_MIN = "15";

const { prisma } = await import("@radar/db");
const S = await import("../src/server/index");
S.resetConfigCache();

const run = randomBytes(4).toString("hex");
const mail = (n: string) => `acct-${run}-${n}@example.test`;

async function anonymous() {
  const { workspace, token } = await S.createAnonymousWorkspace();
  return { id: workspace.id, token };
}

beforeAll(async () => {
  await prisma.dnaLoginToken.deleteMany({ where: { email: { startsWith: "acct-" } } });
});
afterAll(async () => {
  await prisma.dnaWorkspace.deleteMany({ where: { account: { email: { startsWith: `acct-${run}-` } } } });
  await prisma.dnaLoginToken.deleteMany({ where: { email: { startsWith: `acct-${run}-` } } });
});

describe("sign-in tokens", () => {
  it("normalises and validates email addresses", () => {
    expect(S.normalizeEmail("  Alice@Example.COM ")).toBe("alice@example.com");
    expect(() => S.normalizeEmail("not-an-email")).toThrow();
    expect(() => S.normalizeEmail(`${"a".repeat(250)}@x.io`)).toThrow();
  });

  it("stores only the hash of the token and sets a 15 minute expiry", async () => {
    const now = new Date();
    const { token, expiresAt } = await S.issueLoginToken({ email: mail("hash").toUpperCase(), now });
    expect(token).toMatch(S.SECRET_RE);
    expect(expiresAt.getTime() - now.getTime()).toBe(15 * 60_000);
    const row = await prisma.dnaLoginToken.findUniqueOrThrow({ where: { tokenHash: S.sha256Hex(token) } });
    expect(row.email).toBe(mail("hash"));
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("links the email to the current anonymous workspace and is single-use", async () => {
    const ws = await anonymous();
    const { token } = await S.issueLoginToken({ email: mail("link"), requestedWorkspaceId: ws.id });
    const r = await S.consumeLoginToken(token, ws.id);
    expect(r).toMatchObject({ outcome: "linked", workspaceId: ws.id, email: mail("link") });
    const acct = await prisma.dnaAccount.findUniqueOrThrow({ where: { email: mail("link") } });
    expect(acct.workspaceId).toBe(ws.id);
    expect(acct.verifiedAt).not.toBeNull();
    await expect(S.consumeLoginToken(token, ws.id)).rejects.toMatchObject({ code: "TOKEN_USED", status: 410 });
  });

  it("claims a token exactly once under concurrency", async () => {
    const ws = await anonymous();
    const { token } = await S.issueLoginToken({ email: mail("race") });
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => S.consumeLoginToken(token, ws.id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("rejects expired, unknown and malformed tokens", async () => {
    const past = new Date(Date.now() - 16 * 60_000);
    const { token } = await S.issueLoginToken({ email: mail("expired"), now: past });
    await expect(S.consumeLoginToken(token, null)).rejects.toMatchObject({ code: "TOKEN_EXPIRED" });
    await expect(S.consumeLoginToken(S.newSecret(), null)).rejects.toMatchObject({ code: "TOKEN_INVALID" });
    await expect(S.consumeLoginToken("short", null)).rejects.toMatchObject({ code: "TOKEN_INVALID" });
    // the expired token was not consumed by the failed attempt and stays unusable
    const row = await prisma.dnaLoginToken.findUniqueOrThrow({ where: { tokenHash: S.sha256Hex(token) } });
    expect(row.usedAt).toBeNull();
  });

  it("rate-limits link requests per email address", async () => {
    const email = mail("limit");
    for (let i = 0; i < 3; i++) await S.issueLoginToken({ email });
    await expect(S.issueLoginToken({ email: email.toUpperCase() })).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429 });
    // a different address is unaffected
    await expect(S.issueLoginToken({ email: mail("limit-other") })).resolves.toBeTruthy();
  });
});

describe("workspace switching and merge", () => {
  it("switches to the email's workspace and merges watches (deduped), alerts and searches", async () => {
    const email = mail("merge");
    const home = await anonymous();
    await S.consumeLoginToken((await S.issueLoginToken({ email })).token, home.id);
    await prisma.dnaWatch.create({ data: { workspaceId: home.id, chainId: 9999001, address: "0x" + "1".repeat(40) } });
    await prisma.dnaWorkspace.update({ where: { id: home.id }, data: { settings: { defaultNetwork: "base" } } });

    // a second device with its own anonymous data
    const other = await anonymous();
    const dup = await prisma.dnaWatch.create({ data: { workspaceId: other.id, chainId: 9999001, address: "0x" + "1".repeat(40) } });
    const fresh = await prisma.dnaWatch.create({ data: { workspaceId: other.id, chainId: 9999001, address: "0x" + "2".repeat(40) } });
    await prisma.dnaAlert.create({ data: { workspaceId: other.id, watchId: fresh.id, chainId: 9999001, address: fresh.address, kind: "test", dedupeKey: "k1", title: "t", body: "b", severity: "info", occurredAt: new Date() } });
    await prisma.dnaSearch.createMany({ data: [1, 2].map(() => ({ workspaceId: other.id, chainId: 9999001, address: fresh.address, query: fresh.address })) });
    await prisma.dnaWorkspace.update({ where: { id: other.id }, data: { settings: { defaultNetwork: "demo", compactNumbers: true } } });

    const r = await S.consumeLoginToken((await S.issueLoginToken({ email })).token, other.id, { merge: true });
    expect(r.outcome).toBe("switched");
    expect(r.workspaceId).toBe(home.id);
    expect(r.merged).toEqual({ watchesMoved: 1, watchesSkippedDuplicate: 1, watchesSkippedLimit: 0, searchesMoved: 2 });

    const watches = await prisma.dnaWatch.findMany({ where: { workspaceId: home.id } });
    expect(watches.map((w) => w.address).sort()).toEqual(["0x" + "1".repeat(40), "0x" + "2".repeat(40)]);
    expect(await prisma.dnaAlert.count({ where: { workspaceId: home.id, watchId: fresh.id } })).toBe(1);
    expect(await prisma.dnaSearch.count({ where: { workspaceId: home.id } })).toBe(2);
    const settings = (await prisma.dnaWorkspace.findUniqueOrThrow({ where: { id: home.id } })).settings;
    expect(settings).toEqual({ defaultNetwork: "base", compactNumbers: true }); // target wins, missing keys filled
    // the anonymous workspace and its duplicate watch are gone
    expect(await prisma.dnaWorkspace.findUnique({ where: { id: other.id } })).toBeNull();
    expect(await prisma.dnaWatch.findUnique({ where: { id: dup.id } })).toBeNull();
  });

  it("respects the target plan's watchlist limit when merging", async () => {
    const email = mail("cap");
    const home = await anonymous();
    await S.consumeLoginToken((await S.issueLoginToken({ email })).token, home.id);
    const cap = S.limitsFor(await S.effectivePlan(home.id)).watchlist;
    const other = await anonymous();
    await prisma.dnaWatch.createMany({ data: Array.from({ length: cap + 2 }, (_, i) => ({ workspaceId: other.id, chainId: 9999001, address: "0x" + i.toString(16).padStart(40, "a") })) });
    const r = await S.consumeLoginToken((await S.issueLoginToken({ email })).token, other.id);
    expect(r.merged).toMatchObject({ watchesMoved: cap, watchesSkippedLimit: 2 });
    expect(await prisma.dnaWatch.count({ where: { workspaceId: home.id } })).toBe(cap);
  });

  it("discards the anonymous workspace when merge is declined", async () => {
    const email = mail("nomerge");
    const home = await anonymous();
    await S.consumeLoginToken((await S.issueLoginToken({ email })).token, home.id);
    const other = await anonymous();
    await prisma.dnaWatch.create({ data: { workspaceId: other.id, chainId: 9999001, address: "0x" + "3".repeat(40) } });
    const r = await S.consumeLoginToken((await S.issueLoginToken({ email })).token, other.id, { merge: false });
    expect(r).toMatchObject({ outcome: "switched", merged: null, discarded: true, workspaceId: home.id });
    expect(await prisma.dnaWatch.count({ where: { workspaceId: home.id } })).toBe(0);
    expect(await prisma.dnaWorkspace.findUnique({ where: { id: other.id } })).toBeNull();
  });

  it("never merges a workspace that belongs to another account; a new email gets its own workspace", async () => {
    const a = await anonymous();
    await S.consumeLoginToken((await S.issueLoginToken({ email: mail("owner-a") })).token, a.id);
    await prisma.dnaWatch.create({ data: { workspaceId: a.id, chainId: 9999001, address: "0x" + "4".repeat(40) } });
    const r = await S.consumeLoginToken((await S.issueLoginToken({ email: mail("owner-b") })).token, a.id);
    expect(r.outcome).toBe("created");
    expect(r.workspaceId).not.toBe(a.id);
    expect(await prisma.dnaWatch.count({ where: { workspaceId: a.id } })).toBe(1);
    expect((await prisma.dnaAccount.findUniqueOrThrow({ where: { email: mail("owner-a") } })).workspaceId).toBe(a.id);
  });

  it("reports 'already' when the token's email owns the current workspace", async () => {
    const ws = await anonymous();
    await S.consumeLoginToken((await S.issueLoginToken({ email: mail("again") })).token, ws.id);
    const r = await S.consumeLoginToken((await S.issueLoginToken({ email: mail("again") })).token, ws.id);
    expect(r.outcome).toBe("already");
  });
});

describe("device credentials", () => {
  it("resolves workspace cookies and device sessions; revocation invalidates only that credential", async () => {
    const ws = await anonymous();
    await S.consumeLoginToken((await S.issueLoginToken({ email: mail("devices") })).token, ws.id);
    const phone = await S.createSession(ws.id);
    const laptop = await S.createSession(ws.id);
    expect((await S.resolveCredential(ws.token))?.credential.kind).toBe("workspace");
    const p = await S.resolveCredential(phone);
    expect(p?.workspace.id).toBe(ws.id);
    expect(p?.workspace.account?.email).toBe(mail("devices"));

    await S.revokeCredential(phone);
    expect(await S.resolveCredential(phone)).toBeNull();
    expect((await S.resolveCredential(laptop))?.workspace.id).toBe(ws.id);

    // revoking the workspace's own cookie rotates it; sessions keep working
    await S.revokeCredential(ws.token);
    expect(await S.resolveCredential(ws.token)).toBeNull();
    expect((await S.resolveCredential(laptop))?.workspace.id).toBe(ws.id);
    expect(await S.resolveCredential("not a token")).toBeNull();
  });
});

describe("email senders and config", () => {
  it("the log sender never claims delivery and logs the link", async () => {
    const lines: Record<string, unknown>[] = [];
    const s = new S.LogEmailSender((o) => lines.push(o));
    expect(s.delivers).toBe(false);
    await s.send(S.loginEmail("a@b.io", "http://localhost/auth/verify?token=x", 15));
    expect(String(lines[0]?.text)).toContain("http://localhost/auth/verify?token=x");
  });

  it("the Resend sender posts to the API and surfaces provider errors", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const okFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "1" }), { status: 200 });
    }) as unknown as typeof fetch;
    const s = new S.ResendEmailSender({ apiKey: "re_test", from: "Wallet DNA <login@example.test>", fetch: okFetch });
    await s.send(S.loginEmail("a@b.io", "https://dna.example/auth/verify?token=x", 15));
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe("Bearer re_test");
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ to: ["a@b.io"], from: "Wallet DNA <login@example.test>" });

    const bad = new S.ResendEmailSender({ apiKey: "k", from: "f@x.io", fetch: (async () => new Response("nope", { status: 422 })) as unknown as typeof fetch });
    await expect(bad.send(S.loginEmail("a@b.io", "x", 15))).rejects.toBeInstanceOf(S.EmailDeliveryError);
  });

  it("picks the sender from config and refuses the test link flag in production", () => {
    expect(S.emailSender(S.dnaConfig({})).kind).toBe("log");
    expect(S.emailSender(S.dnaConfig({ RESEND_API_KEY: "k", DNA_EMAIL_FROM: "a@b.io", DNA_APP_URL: "https://dna.example" })).kind).toBe("resend");
    expect(() => S.dnaConfig({ RESEND_API_KEY: "k" })).toThrow(/DNA_EMAIL_FROM/);
    expect(() => S.dnaConfig({ NODE_ENV: "production", DNA_EMAIL_DEV_EXPOSE: "1" })).toThrow(/DNA_EMAIL_DEV_EXPOSE/);
    expect(S.dnaConfig({ NODE_ENV: "test", DNA_EMAIL_DEV_EXPOSE: "1" }).DNA_EMAIL_DEV_EXPOSE).toBe(true);
  });
});
