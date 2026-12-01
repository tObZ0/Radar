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
// Never match unless the on-chain registry points at THIS matcher's keys. While a proposal is pending
// (e.g. the 48 h mainnet rotation delay), wait instead of exiting so the container does not crash-loop.
let reg = await m.checkRegistry();
while (!reg.ok) {
  L.warn("waiting: on-chain MatcherRegistry does not (yet) point at this matcher", { detail: reg.detail, signer: signer.address });
  await new Promise((r) => setTimeout(r, 60_000));
  reg = await m.checkRegistry().catch((e) => ({ ok: false, mode: "unknown", detail: String(e) }));
}
L.info("matcher started", { mode: reg.mode, signer: signer.address });
const signal = onShutdown(async () => { await db.end(); });
await m.run(signal);
