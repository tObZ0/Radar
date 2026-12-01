import { baseConfig } from "../config";
import { connect, migrate } from "../db";
import { publicClient } from "../chain";

export async function bootstrap() {
  const cfg = baseConfig();
  const db = connect(cfg.databaseUrl);
  await migrate(db);
  const client = publicClient(cfg);
  const chainId = await client.getChainId();
  if (chainId !== cfg.deployment.chainId) throw new Error(`RPC chain id ${chainId} != deployment chain id ${cfg.deployment.chainId}`);
  return { cfg, db, client };
}

export function onShutdown(fn: () => Promise<void> | void) {
  const ac = new AbortController();
  for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, async () => { ac.abort(); await fn(); process.exit(0); });
  return ac.signal;
}
