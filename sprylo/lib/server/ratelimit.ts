import "server-only";
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { db } from "./db";
import { ApiError } from "./http";

const num = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const RULES = {
  chat: () => [{ window: MINUTE, max: num("RATE_CHAT_PER_MINUTE", 12) }, { window: DAY, max: num("RATE_CHAT_PER_DAY", 200) }],
  host: () => [{ window: MINUTE, max: num("RATE_GENERATE_PER_MINUTE", 8) }, { window: DAY, max: num("RATE_GENERATE_PER_DAY", 80) }],
  avatar: () => [{ window: MINUTE, max: num("RATE_AVATAR_PER_MINUTE", 6) }, { window: DAY, max: num("RATE_AVATAR_PER_DAY", 40) }],
  report: () => [{ window: MINUTE, max: 5 }, { window: DAY, max: 30 }],
  unlock: () => [{ window: MINUTE, max: 10 }, { window: DAY, max: 100 }],
  publish: () => [{ window: MINUTE, max: num("RATE_PUBLISH_PER_MINUTE", 12) }, { window: DAY, max: 60 }],
};

/** Hashed, so raw IP addresses are never stored. */
function clientKey(req: NextRequest) {
  // Fly sets Fly-Client-IP itself. Elsewhere a visitor could fake it, so it is only read on Fly.
  const fly = process.env.FLY_APP_NAME ? req.headers.get("fly-client-ip") : null;
  const ip = fly || req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  return createHash("sha256").update(`${process.env.RATE_LIMIT_SALT ?? "sprylo"}:${ip}`).digest("hex").slice(0, 32);
}

/** Counts one request in a fixed window. Returns the new count. */
export async function hit(key: string, window: number, now = Date.now()): Promise<number> {
  const start = now - (now % window);
  const [row] = await (await db()).query<{ count: number }>(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start = excluded.window_start THEN rate_limits.count + 1 ELSE 1 END,
       window_start = excluded.window_start
     RETURNING count`,
    [key, start],
  );
  return Number(row.count);
}

export async function limit(req: NextRequest, rule: keyof typeof RULES) {
  const who = clientKey(req);
  const now = Date.now();
  for (const { window, max } of RULES[rule]()) {
    if ((await hit(`${rule}:${window}:${who}`, window, now)) > max) {
      const retry = Math.ceil((window - (now % window)) / 1000);
      const wait = window === MINUTE ? `Try again in ${retry} seconds.` : "You have reached today's limit. Try again tomorrow.";
      throw new ApiError(429, `That's a lot of requests. ${wait}`, { "Retry-After": String(retry) });
    }
  }
  if (Math.random() < 0.01) await (await db()).query("DELETE FROM rate_limits WHERE window_start < ?", [now - 2 * DAY]);
}

/** Site-wide ceiling on paid API calls, so a traffic spike cannot run up the bill. */
export async function spend(kind: "ai" | "image") {
  const max = kind === "ai" ? num("AI_DAILY_LIMIT", 3000) : num("IMAGE_DAILY_LIMIT", 300);
  return (await hit(`global:${kind}`, DAY)) <= max;
}
