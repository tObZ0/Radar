import { Keeper, configFromEnv } from "./keeper.js";

const cfg = configFromEnv();
const keeper = new Keeper(cfg);
const pollSeconds = Number(process.env.POLL_SECONDS ?? "60");
const once = process.env.ONCE === "true";
const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));

if (!keeper.payoutsEnabled()) {
  console.log(json({ msg: "ZEC payouts are off: set REGISTRY, DESK_PRIVATE_KEYS, ZCASH_RPC_URL, ZCASH_FROM and a price source. Rounds still settle to the desk." }));
}

async function loop() {
  for (;;) {
    const results = await keeper.tick().catch((err) => {
      console.error(json({ msg: "tick failed", reason: String(err) }));
      return { rounds: [] };
    });
    if (once) {
      console.log(json({ msg: "done", ...results }));
      return;
    }
    await new Promise((r) => setTimeout(r, pollSeconds * 1000));
  }
}

void loop();
