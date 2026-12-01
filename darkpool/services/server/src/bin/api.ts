import { serve } from "@hono/node-server";
import { createApi } from "../api";
import { env } from "../config";
import { log } from "../log";
import { bootstrap, onShutdown } from "./common";

const { cfg, db, client } = await bootstrap();
const app = createApi({ db, client, cfg, batchMs: env.int("BATCH_MS", 1000), corsOrigin: process.env.CORS_ORIGIN });
const port = env.int("API_PORT", 8787);
const server = serve({ fetch: app.fetch, port, hostname: process.env.API_HOST ?? "127.0.0.1" });
log("api").info("listening", { port, chainId: cfg.deployment.chainId });
onShutdown(async () => { server.close(); await db.end(); });
