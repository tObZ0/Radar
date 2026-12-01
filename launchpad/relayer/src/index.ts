import { loadConfig } from "./config.js";
import { Relayer } from "./relayer.js";
import { createRelayerServer } from "./server.js";
import { MemoryStore, PgStore } from "./store.js";

const cfg = loadConfig();
const store = cfg.databaseUrl ? new PgStore(cfg.databaseUrl) : new MemoryStore();
await store.init();
const relayer = new Relayer(cfg, store);
const info = await relayer.info();
if (!info.chainIdMatches) {
  console.error(`RPC chain id ${info.chainId} does not match deployment ${cfg.deployment.chainId}`);
  process.exit(1);
}
createRelayerServer(relayer, cfg.corsOrigin).listen(cfg.port, () => {
  // Only static, non-identifying startup information is logged.
  console.log(`relayer ${info.relayer} on chain ${info.chainId}, port ${cfg.port}, store=${cfg.databaseUrl ? "postgres" : "memory"}`);
});
