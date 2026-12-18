/** Run one pass of every loop (useful for smoke tests and cron-style hosting). */
import { agentState } from "@scribe/db";
import { createContext } from "./context";
import { followChain } from "./follower";
import { analyzePending } from "./analyst";
import { snapshotNetwork } from "./network";
import { publishDue } from "./publisher";
import { syncTreasury } from "./treasury";
import { runJobs } from "./jobs";

const ctx = createContext();
await agentState(ctx.db);
await ctx.db.agentState.update({ where: { id: 1 }, data: { lastHeartbeat: new Date(), workerId: `${ctx.workerId}-once` } });
const r: Record<string, unknown> = {};
for (const [name, fn] of Object.entries({ follower: followChain, network: snapshotNetwork, jobs: (c: typeof ctx) => runJobs(c, 50), analyst: (c: typeof ctx) => analyzePending(c, 50), publisher: publishDue, treasury: syncTreasury })) {
  try {
    r[name] = (await fn(ctx)) ?? "ok";
  } catch (e) {
    r[name] = `error: ${e instanceof Error ? e.message : String(e)}`;
  }
}
console.log(JSON.stringify(r, null, 2));
await ctx.db.$disconnect();
