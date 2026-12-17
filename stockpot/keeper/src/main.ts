import { Keeper, configFromEnv } from "./keeper.js";

const cfg = configFromEnv();
const keeper = new Keeper(cfg);
const pollSeconds = Number(process.env.POLL_SECONDS ?? "60");
const once = process.env.ONCE === "true";

async function loop() {
  for (;;) {
    const results = await keeper.tick().catch((err) => {
      console.error(JSON.stringify({ msg: "tick failed", reason: String(err) }));
      return [];
    });
    if (once) {
      console.log(JSON.stringify({ msg: "done", results }));
      return;
    }
    await new Promise((r) => setTimeout(r, pollSeconds * 1000));
  }
}

void loop();
