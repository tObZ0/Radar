// Keeps the database in step with the chain. Optional: the app also syncs when pages are read.
import "./env.ts";
const { syncChain, syncStatus } = await import("../src/server/chain.ts");
const { closeDb } = await import("../src/server/db.ts");
const { getConfig, isDemo } = await import("../src/server/config.ts");
if (isDemo()) { console.error("The indexer needs CHAIN_MODE=chain."); process.exit(1); }
console.log(`Indexing ${getConfig().chainName}`);
let stop = false, last = "";
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { stop = true; });
while (!stop) {
  await syncChain({ force: true, budgetMs: 30_000 });
  const line = syncStatus.error ?? `block ${syncStatus.cursor} of ${syncStatus.head}`;
  if (line !== last) console.log(line);
  last = line;
  if (process.argv.includes("--once") && (syncStatus.error || syncStatus.cursor >= syncStatus.head)) break;
  if (syncStatus.error || syncStatus.cursor >= syncStatus.head) await new Promise((r) => setTimeout(r, 2000));
}
await closeDb();
process.exit(syncStatus.error ? 1 : 0);
