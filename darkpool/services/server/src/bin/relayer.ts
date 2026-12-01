import { privateKeyToAccount } from "viem/accounts";
import { Relayer } from "../relayer";
import { env } from "../config";
import { bootstrap, onShutdown } from "./common";

const { cfg, db, client } = await bootstrap();
const r = new Relayer(db, client, cfg, privateKeyToAccount(env.hex32("RELAYER_PRIVATE_KEY")));
await r.run(onShutdown(async () => { await db.end(); }));
