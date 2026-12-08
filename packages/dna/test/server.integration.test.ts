import { beforeAll, describe, expect, it } from "vitest";

process.env.DATABASE_URL ??= "postgresql://radar:radar@localhost:5432/radar";
process.env.DNA_JOB_MODE = "inline";

const { prisma } = await import("@radar/db");
const S = await import("../src/server/index");
const { DEMO_WALLETS, DEMO_NETWORK } = await import("../src/index");

const lead = DEMO_WALLETS[0]!.address;

async function waitFor(id: string) {
  for (let i = 0; i < 200; i++) {
    const j = await prisma.dnaAnalysis.findUniqueOrThrow({ where: { id } });
    if (j.status === "COMPLETE" || j.status === "FAILED") return j;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("job did not finish");
}

beforeAll(async () => {
  await prisma.dnaAnalysis.deleteMany({ where: { chainId: DEMO_NETWORK.chainId } });
  await prisma.dnaProfile.deleteMany({ where: { chainId: DEMO_NETWORK.chainId } });
  await prisma.dnaWorkspace.deleteMany({ where: { tokenHash: { startsWith: "test-" } } });
});

describe("analysis pipeline (demo network, real database)", () => {
  it("runs a queued job end-to-end and persists the profile and snapshot", async () => {
    const r = await S.enqueueAnalysis(DEMO_NETWORK, lead, { force: true });
    expect(r.status).toBe("queued");
    const job = await waitFor(r.analysisId!);
    expect(job.error).toBeNull();
    expect(job.status).toBe("COMPLETE");
    expect(job.progress).toBe(100);
    const stored = await S.loadProfile(DEMO_NETWORK.chainId, lead);
    expect(stored!.profile.dataMode).toBe("demo");
    const row = await prisma.dnaProfile.findUniqueOrThrow({ where: { chainId_address: { chainId: DEMO_NETWORK.chainId, address: lead } } });
    expect(row.dataMode).toBe("DEMO");
    expect(row.labels).toContain("smart-money-candidate");
    expect(await prisma.dnaSnapshot.count({ where: { chainId: DEMO_NETWORK.chainId, address: lead } })).toBeGreaterThan(0);
  });

  it("serves a fresh profile instead of re-running, unless forced", async () => {
    expect((await S.enqueueAnalysis(DEMO_NETWORK, lead, {})).status).toBe("fresh");
    const forced = await S.enqueueAnalysis(DEMO_NETWORK, lead, { force: true });
    expect(forced.status).toBe("queued");
    // a second request while the first is active joins it
    const joined = await S.enqueueAnalysis(DEMO_NETWORK, lead, { force: true });
    expect(joined.analysisId).toBe(forced.analysisId);
    await waitFor(forced.analysisId!);
  });

  it("records a FAILED job with the provider error code for unconfigured networks", async () => {
    const job = await prisma.dnaAnalysis.create({ data: { chainId: 99999, address: lead } });
    await S.runAnalysisJob(job.id);
    const j = await prisma.dnaAnalysis.findUniqueOrThrow({ where: { id: job.id } });
    expect(j.status).toBe("FAILED");
    expect(j.errorCode).toBe("UNSUPPORTED");
  });
});

describe("plans", () => {
  it("enforces the free daily investigation limit atomically", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: "test-limit" } });
    const limit = S.limitsFor("FREE").dailyInvestigations!;
    const results = await Promise.all(Array.from({ length: limit + 3 }, () => S.consumeInvestigation(ws.id, "FREE")));
    expect(results.filter((r) => r.allowed)).toHaveLength(limit);
    expect((await S.consumeInvestigation(ws.id, "PRO")).allowed).toBe(true);
  });

  it("unlocks every feature on the demo network only", () => {
    expect(S.can("FREE", "relationshipGraph", DEMO_NETWORK)).toBe(true);
    expect(S.can("FREE", "relationshipGraph", { demo: false })).toBe(false);
    expect(S.can("PRO", "comparison", { demo: false })).toBe(true);
  });

  it("does not grant Pro from an inactive subscription", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: "test-sub", subscription: { create: { plan: "PRO", status: "past_due" } } } });
    expect(await S.effectivePlan(ws.id)).toBe("FREE");
    await prisma.dnaSubscription.update({ where: { workspaceId: ws.id }, data: { status: "active" } });
    expect(await S.effectivePlan(ws.id)).toBe("PRO");
  });
});

describe("watchlist alerts", () => {
  it("stores a baseline first, then emits deduplicated alerts for new activity", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: "test-watch", plan: "PRO" } });
    const w = await prisma.dnaWatch.create({ data: { workspaceId: ws.id, chainId: DEMO_NETWORK.chainId, address: lead } });
    const first = await S.checkWatch(w.id);
    expect(first.baseline).toBe(true);
    expect(first.created).toBe(0);
    // Simulate an older baseline: drop the latest trades from the snapshot.
    const watch = await prisma.dnaWatch.findUniqueOrThrow({ where: { id: w.id } });
    const snap = watch.lastSnapshot as { tradeIds: string[]; tokens: string[] };
    const removed = snap.tradeIds.slice(-6);
    await prisma.dnaWatch.update({ where: { id: w.id }, data: { lastSnapshot: { ...snap, tradeIds: snap.tradeIds.slice(0, -6) } } });
    const second = await S.checkWatch(w.id);
    expect(second.created).toBeGreaterThan(0);
    const alerts = await prisma.dnaAlert.findMany({ where: { watchId: w.id } });
    expect(alerts.every((a) => !a.txHash || removed.some((id) => id.startsWith(a.txHash!)) || a.kind === "NEW_COUNTERPARTY" || a.kind === "BEHAVIOR_CHANGE")).toBe(true);
    const third = await S.checkWatch(w.id);
    expect(third.created).toBe(0);
  });
});

describe("input resolution", () => {
  it("validates addresses and refuses secrets", async () => {
    expect(await S.resolveInput("0x52908400098527886E0F7030069857D2E4169EE7")).toMatchObject({ ok: true, address: "0x52908400098527886e0f7030069857d2e4169ee7" });
    expect(await S.resolveInput("0x52908400098527886E0F7030069857D2E4169Ee7")).toMatchObject({ ok: false, code: "BAD_CHECKSUM" });
    expect(await S.resolveInput("4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318")).toMatchObject({ ok: false, code: "PRIVATE_KEY" });
    expect(await S.resolveInput("legal winner thank year wave sausage worth useful legal winner thank yellow")).toMatchObject({ ok: false, code: "PRIVATE_KEY" });
    expect(await S.resolveInput("0x" + "a".repeat(64))).toMatchObject({ ok: false, code: "TX_HASH" });
    expect(await S.resolveInput("hello")).toMatchObject({ ok: false, code: "INVALID" });
  });
});

describe("AI explanation layer", () => {
  it("keeps only paragraphs with valid citations and caches the result", async () => {
    const stored = (await S.loadProfile(DEMO_NETWORK.chainId, lead))!.profile;
    stored.generatedAt += 1; // unique cache key for this test
    const fake = {
      beta: {
        messages: {
          create: async () => ({
            model: "claude-opus-5-5",
            stop_reason: "end_turn",
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  headline: "Demo data: a historically profitable early entrant",
                  sections: [{ title: "Profitability", paragraphs: [{ text: "Win rate is high.", citations: ["M:winRate"] }, { text: "Invented claim.", citations: [] }, { text: "Bogus.", citations: ["E999"] }] }],
                  caveats: ["Past behaviour only."],
                }),
              },
            ],
          }),
        },
      },
    };
    const r = await S.generateAiReport(stored, fake as never);
    expect(r.sections[0]!.paragraphs).toHaveLength(1);
    expect(r.rejected).toBe(2);
    const again = await S.getCachedAiReport(stored);
    expect(again?.headline).toBe(r.headline);
  });
});

describe("volume cache (real database)", () => {
  it("persists measured ratios and confirmed misses, not skipped requests", async () => {
    const { volumeKey } = await import("../src/index");
    const net = { ...DEMO_NETWORK, chainId: 990_001 };
    await prisma.dnaPriceCache.deleteMany({ where: { key: { startsWith: `vol:${net.chainId}:` } } });
    const a = { asset: "0x00000000000000000000000000000000000000aa", timestamp: 1_700_000_000 };
    const b = { asset: "0x00000000000000000000000000000000000000bb", timestamp: 1_700_000_000 };
    const c = { asset: "0x00000000000000000000000000000000000000cc", timestamp: 1_700_000_000 };
    let calls = 0;
    const inner = {
      name: "fake-volume",
      volumeChange: async () => new Map<string, number>(),
      // a: measured, b: confirmed missing, c: skipped (e.g. rate limited)
      measure: async (reqs: { asset: string; timestamp: number }[]) => {
        calls++;
        const values = new Map<string, number>();
        const missing = new Set<string>();
        for (const r of reqs) {
          if (r.asset === a.asset) values.set(volumeKey(r.asset, r.timestamp), 1.75);
          if (r.asset === b.asset) missing.add(volumeKey(r.asset, r.timestamp));
        }
        return { values, missing };
      },
    };
    const cached = new S.CachedVolumeSource(inner);
    const first = await cached.volumeChange([a, b, c], net);
    expect([...first]).toEqual([[volumeKey(a.asset, a.timestamp), 1.75]]);
    const rows = await prisma.dnaPriceCache.findMany({ where: { key: { startsWith: `vol:${net.chainId}:` } }, orderBy: { key: "asc" } });
    expect(rows.map((r) => [r.key, r.usd, r.source])).toEqual([
      [`vol:${net.chainId}:${volumeKey(a.asset, a.timestamp)}`, 1.75, "fake-volume"],
      [`vol:${net.chainId}:${volumeKey(b.asset, b.timestamp)}`, null, "fake-volume"],
    ]);
    // second call: a from cache, b a fresh confirmed miss (not retried), only c asked again
    const asked: string[] = [];
    inner.measure = async (reqs) => {
      calls++;
      asked.push(...reqs.map((r) => r.asset));
      return { values: new Map(), missing: new Set() };
    };
    const second = await cached.volumeChange([a, b, c], net);
    expect(second.get(volumeKey(a.asset, a.timestamp))).toBe(1.75);
    expect(second.has(volumeKey(b.asset, b.timestamp))).toBe(false);
    expect(asked).toEqual([c.asset]);
    expect(calls).toBe(2);
    await prisma.dnaPriceCache.deleteMany({ where: { key: { startsWith: `vol:${net.chainId}:` } } });
  });
});

describe("cross-network profiles (real database)", () => {
  const addr = "0x00000000000000000000000000000000c0ffee01";
  const row = (chainId: number, dataMode: "LIVE" | "DEMO", totalTxs: number) => ({
    chainId, address: addr, dataMode, engineVersion: "test", generatedAt: new Date(), totalTxs, swaps: 3, tokensTraded: 2, closedPositions: 1, labels: [], coverageComplete: true, data: {},
  });

  it("lists stored live profiles on other networks first, never demo ones, then unanalysed networks", async () => {
    await prisma.dnaProfile.deleteMany({ where: { address: addr } });
    await prisma.dnaProfile.createMany({ data: [row(1, "LIVE", 10), row(8453, "LIVE", 40), row(DEMO_NETWORK.chainId, "DEMO", 99)] });
    const env = { ...process.env, ETHERSCAN_API_KEY: "test" };
    const others = await S.otherNetworks(1, addr, env);
    expect(others[0]).toMatchObject({ slug: "base", analysed: true, summary: { totalTxs: 40 } });
    expect(others.some((o) => o.chainId === 1)).toBe(false);
    expect(others.some((o) => o.chainId === DEMO_NETWORK.chainId)).toBe(false);
    expect(others.slice(1).every((o) => !o.analysed)).toBe(true);
    expect(await S.otherNetworks(DEMO_NETWORK.chainId, addr, env)).toEqual([]);
    await prisma.dnaProfile.deleteMany({ where: { address: addr } });
  });
});
