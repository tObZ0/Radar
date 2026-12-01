import { Indexer } from "../indexer";
import { bootstrap, onShutdown } from "./common";

const { cfg, db, client } = await bootstrap();
await new Indexer(db, client, cfg).run(onShutdown(async () => { await db.end(); }));
