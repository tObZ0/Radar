/**
 * Scribe autonomous agent. A persistent process (not tied to any browser session) running
 * independent loops with their own intervals, read live from AgentState so the UI can retune
 * or pause them. Each loop catches its own errors; one failing loop never stops the others.
 */
import { createServer } from "node:http";
import { agentState } from "@scribe/db";
import { createContext, type Ctx } from "./context";
import { followChain } from "./follower";
import { analyzePending } from "./analyst";
import { snapshotNetwork } from "./network";
import { publishDue } from "./publisher";
import { syncTreasury } from "./treasury";
import { runJobs } from "./jobs";

type Loop = { name: string; intervalKey: "blockPollMs" | "networkPollMs" | "analysisPollMs" | "publishPollMs" | "treasuryPollMs" | null; fixedMs?: number; run: (ctx: Ctx) => Promise<unknown>; respectsPause: boolean };

const LOOPS: Loop[] = [
  { name: "follower", intervalKey: "blockPollMs", run: followChain, respectsPause: true },
  { name: "network", intervalKey: "networkPollMs", run: snapshotNetwork, respectsPause: true },
  { name: "analyst", intervalKey: "analysisPollMs", run: (c) => analyzePending(c), respectsPause: true },
  { name: "publisher", intervalKey: "publishPollMs", run: publishDue, respectsPause: true },
  { name: "treasury", intervalKey: "treasuryPollMs", run: syncTreasury, respectsPause: false },
  { name: "jobs", intervalKey: null, fixedMs: 10_000, run: (c) => runJobs(c), respectsPause: true },
];

const status: Record<string, { lastRun: string | null; lastOk: string | null; lastError: string | null; consecutiveFailures: number }> = {};
let stopping = false;

async function loop(ctx: Ctx, l: Loop) {
  status[l.name] = { lastRun: null, lastOk: null, lastError: null, consecutiveFailures: 0 };
  while (!stopping) {
    let wait = l.fixedMs ?? 30_000;
    try {
      const st = await agentState(ctx.db);
      if (l.intervalKey) wait = Math.max(5_000, st[l.intervalKey]);
      if (!(l.respectsPause && st.paused)) {
        status[l.name]!.lastRun = new Date().toISOString();
        await l.run(ctx);
        status[l.name]!.lastOk = new Date().toISOString();
        status[l.name]!.consecutiveFailures = 0;
        status[l.name]!.lastError = null;
      }
    } catch (e) {
      const s = status[l.name]!;
      s.consecutiveFailures++;
      s.lastError = e instanceof Error ? e.message : String(e);
      // back off on repeated failure: ×2 per failure, capped at 10 minutes
      wait = Math.min(600_000, wait * 2 ** Math.min(5, s.consecutiveFailures));
      await ctx.log("error", l.name, `Loop error: ${s.lastError}`, { consecutiveFailures: s.consecutiveFailures, nextRetryMs: wait });
    }
    await new Promise((r) => setTimeout(r, wait));
  }
}

async function heartbeat(ctx: Ctx) {
  while (!stopping) {
    await ctx.db.agentState
      .update({ where: { id: 1 }, data: { lastHeartbeat: new Date(), workerId: ctx.workerId } })
      .catch((e) => console.error(JSON.stringify({ level: "error", component: "heartbeat", message: String(e) })));
    await new Promise((r) => setTimeout(r, 10_000));
  }
}

async function main() {
  if (!process.env.SCRIBE_DATABASE_URL) throw new Error("SCRIBE_DATABASE_URL is required");
  const ctx = createContext();
  await agentState(ctx.db);
  await ctx.db.agentState.update({ where: { id: 1 }, data: { workerId: ctx.workerId, workerStartedAt: new Date(), lastHeartbeat: new Date() } });
  await ctx.log("info", "agent", "Scribe agent started", {
    workerId: ctx.workerId,
    chainSource: ctx.chain.name,
    indexers: ctx.indexers.map((i) => i.name),
    llm: ctx.llm ? ctx.llm.cfg.model : "not configured",
    x: ctx.x ? "configured" : "not configured",
  });

  const port = Number(process.env.SCRIBE_WORKER_PORT ?? 8788);
  createServer(async (req, res) => {
    if (req.url !== "/health") {
      res.writeHead(404).end();
      return;
    }
    let db = true;
    try {
      await ctx.db.$queryRaw`SELECT 1`;
    } catch {
      db = false;
    }
    const st = await agentState(ctx.db).catch(() => null);
    const ok = db && Object.values(status).every((s) => s.consecutiveFailures < 5);
    res.writeHead(ok ? 200 : 503, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok, db, workerId: ctx.workerId, paused: st?.paused ?? null, indexedHeight: st?.indexedHeight ?? null, tipHeight: st?.tipHeight ?? null, loops: status }));
  }).listen(port, () => console.log(JSON.stringify({ level: "info", component: "agent", message: `health on :${port}/health` })));

  const shutdown = async () => {
    stopping = true;
    await ctx.log("info", "agent", "Scribe agent stopping");
    await ctx.db.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await Promise.all([heartbeat(ctx), ...LOOPS.map((l) => loop(ctx, l))]);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
