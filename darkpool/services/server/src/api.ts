/**
 * Intake + read API. It cannot decrypt anything:
 *  - POST /v1/orders stores fixed-size ciphertext under a random client handle.
 *  - Status, history and OTC endpoints serve ciphertext only.
 *  - Stats and trades come from public on-chain events (indexer tables).
 * No endpoint requires or records a wallet address. IPs are used for in-memory rate limiting only and never logged.
 */
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import type { PublicClient } from "viem";
import { networkStatus } from "@darkpool/chain";
import { ORDER_PAD, STATUS_PAD, randomBytes, toHex } from "@darkpool/crypto";
import type { Db } from "./db";
import type { BaseConfig } from "./config";
import { Reader } from "./chain";
import { referenceCandles } from "./reference";

// HPKE ciphertext = padded plaintext + 16-byte tag; base64 length is therefore fixed.
const b64len = (n: number) => 4 * Math.ceil(n / 3);
export const ORDER_CT_B64 = b64len(ORDER_PAD + 16);
const ENC_B64 = b64len(32);
const OTC_CT_MAX = b64len(4096 + 16);

const handleRe = /^[0-9a-f]{32}$/;
const b64Re = /^[A-Za-z0-9+/]+={0,2}$/;

const envelopeSchema = z.object({
  v: z.literal(1),
  handle: z.string().regex(handleRe),
  enc: z.string().length(ENC_B64).regex(b64Re),
  ct: z.string().length(ORDER_CT_B64).regex(b64Re),
});

class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(private limit: number, private windowMs: number) {}
  allow(key: string) {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.reset < now) {
      this.hits.set(key, { n: 1, reset: now + this.windowMs });
      if (this.hits.size > 50_000) this.hits.clear();
      return true;
    }
    h.n++;
    return h.n <= this.limit;
  }
}

export interface ApiDeps {
  db: Db;
  client: PublicClient;
  cfg: BaseConfig;
  batchMs: number;
  corsOrigin?: string;
  ipOf?: (c: unknown) => string;
}

export function createApi(d: ApiDeps) {
  const app = new Hono();
  const reader = new Reader(d.client, d.cfg);
  const writeLimit = new RateLimiter(30, 60_000);
  const readLimit = new RateLimiter(600, 60_000);
  const ip = (c: any): string => d.ipOf?.(c) ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.env?.incoming?.socket?.remoteAddress ?? "local";

  app.use("*", cors({ origin: d.corsOrigin ?? "*", allowMethods: ["GET", "POST", "PUT"], maxAge: 600 }));
  app.use("*", async (c, next) => {
    const isWrite = c.req.method !== "GET";
    if (!(isWrite ? writeLimit : readLimit).allow(ip(c))) return c.json({ error: "rate limited" }, 429);
    await next();
    c.header("cache-control", "no-store");
    c.header("referrer-policy", "no-referrer");
  });

  app.get("/health", async (c) => {
    try {
      await d.db.query("SELECT 1");
      const block = await d.client.getBlockNumber({ cacheTime: 0 });
      return c.json({ ok: true, block: block.toString() });
    } catch (e) {
      return c.json({ ok: false, error: String(e) }, 503);
    }
  });

  /** Public deployment info. The HPKE key is returned for display only: clients MUST read it from the registry. */
  app.get("/v1/config", async (c) => {
    const dep = d.cfg.deployment;
    let matcher: unknown = { available: false };
    try {
      const m = await reader.matcher();
      matcher = { available: true, signer: m.signer, mode: m.modeName, measurement: m.measurement, activatedAt: Number(m.activatedAt) };
    } catch (e) {
      matcher = { available: false, reason: String(e) };
    }
    return c.json({
      chainId: dep.chainId, network: networkStatus(dep.chainId), mockTokens: dep.mockTokens,
      contracts: { vault: dep.vault, settlement: dep.settlement, registry: dep.registry },
      markets: [{ id: dep.marketWhypeUsdc, base: { address: dep.whype, symbol: "WHYPE", decimals: 18 }, quote: { address: dep.usdc, symbol: "USDC", decimals: 6 } }],
      batchIntervalMs: d.batchMs, matcher, deployedAtBlock: dep.deployedAtBlock,
    });
  });

  // ── order intake (ciphertext only) ──
  app.post("/v1/orders", async (c) => {
    const parsed = envelopeSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "invalid envelope" }, 400);
    const e = parsed.data;
    const r = await d.db.query("INSERT INTO envelopes(handle, enc, ct) VALUES ($1,$2,$3) ON CONFLICT (handle) DO NOTHING", [e.handle, e.enc, e.ct]);
    if (r.rowCount === 0) return c.json({ error: "handle already used" }, 409);
    return c.json({ handle: e.handle, accepted: true }, 202);
  });

  // ── encrypted status (POST so handles stay out of URLs and access logs) ──
  app.post("/v1/status", async (c) => {
    const body = z.object({ handles: z.array(z.string().regex(handleRe)).max(200), after: z.record(z.number().int().min(0)).optional() })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid request" }, 400);
    const { rows } = await d.db.query<{ handle: string; seq: number; enc: string; ct: string }>(
      "SELECT handle, seq, enc, ct FROM statuses WHERE handle = ANY($1) ORDER BY handle, seq", [body.data.handles],
    );
    const after = body.data.after ?? {};
    return c.json({ statuses: rows.filter((r) => r.seq > (after[r.handle] ?? 0)).map((r) => ({ v: 1, ...r })) });
  });

  // ── client-encrypted history backup ──
  app.get("/v1/history/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^0x[0-9a-f]{32}$/.test(id)) return c.json({ error: "invalid id" }, 400);
    const { rows } = await d.db.query<{ blob: string; updated_at: Date }>("SELECT blob, updated_at FROM history_blobs WHERE history_id=$1", [id]);
    if (!rows[0]) return c.json({ blob: null });
    return c.json({ blob: rows[0].blob, updatedAt: rows[0].updated_at });
  });
  app.put("/v1/history/:id", async (c) => {
    const id = c.req.param("id");
    const body = z.object({ blob: z.string().max(400_000).regex(b64Re) }).safeParse(await c.req.json().catch(() => null));
    if (!/^0x[0-9a-f]{32}$/.test(id) || !body.success) return c.json({ error: "invalid request" }, 400);
    await d.db.query(
      "INSERT INTO history_blobs(history_id, blob, updated_at) VALUES ($1,$2,now()) ON CONFLICT (history_id) DO UPDATE SET blob=$2, updated_at=now()",
      [id, body.data.blob],
    );
    return c.json({ ok: true });
  });

  // ── OTC: end-to-end encrypted message relay ──
  app.post("/v1/otc/rooms", async (c) => {
    const room = toHex(randomBytes(16)).slice(2);
    await d.db.query("INSERT INTO otc_rooms(room_id) VALUES ($1)", [room]);
    return c.json({ roomId: room }, 201);
  });
  app.post("/v1/otc/rooms/:id/messages", async (c) => {
    const id = c.req.param("id");
    const body = z.object({ enc: z.string().length(ENC_B64).regex(b64Re), ct: z.string().max(OTC_CT_MAX).regex(b64Re) }).safeParse(await c.req.json().catch(() => null));
    if (!handleRe.test(id) || !body.success) return c.json({ error: "invalid request" }, 400);
    const exists = await d.db.query("SELECT 1 FROM otc_rooms WHERE room_id=$1", [id]);
    if (!exists.rowCount) return c.json({ error: "unknown room" }, 404);
    const count = await d.db.query<{ n: string }>("SELECT count(*)::text n FROM otc_messages WHERE room_id=$1", [id]);
    if (Number(count.rows[0]!.n) >= 500) return c.json({ error: "room full" }, 429);
    const r = await d.db.query<{ seq: number }>("INSERT INTO otc_messages(room_id, enc, ct) VALUES ($1,$2,$3) RETURNING seq", [id, body.data.enc, body.data.ct]);
    return c.json({ seq: r.rows[0]!.seq }, 201);
  });
  app.get("/v1/otc/rooms/:id/messages", async (c) => {
    const id = c.req.param("id");
    const after = Number(c.req.query("after") ?? 0);
    if (!handleRe.test(id)) return c.json({ error: "invalid room" }, 400);
    const { rows } = await d.db.query("SELECT seq, enc, ct, created_at FROM otc_messages WHERE room_id=$1 AND seq > $2 ORDER BY seq LIMIT 200", [id, after]);
    return c.json({ messages: rows });
  });

  // ── public, on-chain-derived data ──
  app.get("/v1/trades", async (c) => {
    const { rows } = await d.db.query(
      `SELECT batch_id::text, price_x18::text, base_volume::text, fills, tx_hash, block_number::text, extract(epoch from block_time)::bigint AS ts
       FROM chain_batches WHERE chain_id=$1 AND market_id=$2 ORDER BY block_number DESC, batch_id DESC LIMIT 500`,
      [d.cfg.deployment.chainId, d.cfg.deployment.marketWhypeUsdc],
    );
    return c.json({ source: "DarkPoolSettlement BatchSettled events", trades: rows });
  });

  app.get("/v1/stats", async (c) => {
    const chainId = d.cfg.deployment.chainId;
    const [totals, daily, vault, otc, cp] = await Promise.all([
      d.db.query(`SELECT count(*)::int AS batches, coalesce(sum(fills),0)::int AS fills, coalesce(sum(base_volume),0)::text AS base_volume,
                  coalesce(sum(base_volume * price_x18 / 1e18),0)::text AS quote_volume FROM chain_batches WHERE chain_id=$1`, [chainId]),
      d.db.query(`SELECT date_trunc('day', block_time) AS day, count(*)::int AS batches, sum(base_volume)::text AS base_volume,
                  sum(base_volume * price_x18 / 1e18)::text AS quote_volume FROM chain_batches WHERE chain_id=$1
                  GROUP BY 1 ORDER BY 1 DESC LIMIT 30`, [chainId]),
      d.db.query(`SELECT token, sum(CASE WHEN kind='deposit' THEN amount ELSE -amount END)::text AS net, count(*)::int AS events
                  FROM chain_vault WHERE chain_id=$1 GROUP BY token`, [chainId]),
      d.db.query(`SELECT count(*)::int AS n FROM chain_otc WHERE chain_id=$1`, [chainId]),
      d.db.query(`SELECT last_block::text FROM indexer_checkpoint WHERE chain_id=$1`, [chainId]),
    ]);
    return c.json({
      source: "indexed DarkPoolSettlement / DarkPoolVault events", chainId,
      indexedThroughBlock: cp.rows[0]?.last_block ?? null,
      totals: { ...totals.rows[0], otcSettlements: otc.rows[0]?.n ?? 0 },
      daily: daily.rows,
      vaultNetFlows: vault.rows,
    });
  });

  app.get("/v1/reference/candles", async (c) => c.json(await referenceCandles(c.req.query("interval") ?? "1h")));

  return app;
}

export { STATUS_PAD };
