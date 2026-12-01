import { Matcher } from "../matcher";
import { env } from "../config";
import { log } from "../log";
import { bootstrap, onShutdown } from "./common";
import { matcherKeys } from "./keys";

const L = log("matcher");
const { cfg, db, client } = await bootstrap();
const { seed, hpke, signer } = await matcherKeys();
const m = new Matcher(db, client, cfg, {
  seed, hpke, signer,
  batchMs: env.int("BATCH_MS", 1000),
  maxOrderLifetimeSec: env.int("MAX_ORDER_LIFETIME_SEC", 30 * 86400),
  maxOpenPerMaker: env.int("MAX_OPEN_PER_MAKER", 50),
  minBase: BigInt(process.env.MIN_ORDER_BASE ?? "10000000000000000"), // 0.01 WHYPE
  minQuote: BigInt(process.env.MIN_ORDER_QUOTE ?? "500000"), // 0.5 USDC
});
const reg = await m.checkRegistry();
if (!reg.ok) {
  L.error("refusing to start: on-chain MatcherRegistry does not point at this matcher", { detail: reg.detail });
  process.exit(1);
}
L.info("matcher started", { mode: reg.mode, signer: signer.address });
const signal = onShutdown(async () => { await db.end(); });
await m.run(signal);
