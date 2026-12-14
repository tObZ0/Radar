import "server-only";
import Redis from "ioredis";
import { log } from "./log";

let client: Redis | null | undefined;

/** Shared Redis connection, or null when REDIS_URL is unset or unreachable (callers fall back to memory). */
export function redis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.REDIS_URL;
  if (!url) return (client = null);
  client = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false });
  client.on("error", (e) => log.warn({ err: e.message }, "redis error"));
  return client;
}
