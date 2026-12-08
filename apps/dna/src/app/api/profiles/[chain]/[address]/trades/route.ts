import { z } from "zod";
import { loadProfile } from "@radar/dna/server";
import { addressOr400, HttpError, networkOr404, ok, parseQuery, route } from "@/lib/server/api";

const Q = z.object({
  token: z.string().optional(),
  side: z.enum(["buy", "sell", "all"]).default("all"),
  outcome: z.enum(["profitable", "unprofitable", "all"]).default("all"),
  from: z.coerce.number().int().optional(),
  to: z.coerce.number().int().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(10).max(200).default(50),
});

/** Filtered, paginated trade history plus aggregates over the filtered set. */
export const GET = route<{ chain: string; address: string }>({ rpm: 240 }, async ({ req, params }) => {
  const n = networkOr404(params.chain);
  const q = parseQuery(req, Q);
  const stored = await loadProfile(n.chainId, addressOr400(params.address));
  if (!stored) throw new HttpError(404, "NO_PROFILE", "This wallet has not been analysed yet.");
  const p = stored.profile;
  const posPnl = new Map(p.positions.map((x) => [x.id, x.realizedPnlUsd]));
  let t = [...p.trades];
  if (q.token) t = t.filter((x) => x.token.address === q.token!.toLowerCase());
  if (q.side !== "all") t = t.filter((x) => x.side === q.side);
  if (q.from) t = t.filter((x) => x.timestamp >= q.from!);
  if (q.to) t = t.filter((x) => x.timestamp <= q.to!);
  if (q.outcome !== "all")
    t = t.filter((x) => {
      const pnl = x.side === "sell" ? x.realizedPnlUsd : posPnl.get(x.positionId) ?? null;
      return pnl !== null && (q.outcome === "profitable" ? pnl > 0 : pnl < 0);
    });
  t.sort((a, b) => b.timestamp - a.timestamp);
  const priced = t.filter((x) => x.usdValue !== null);
  const sells = t.filter((x) => x.side === "sell" && x.realizedPnlUsd !== null);
  const agg = {
    count: t.length,
    buys: t.filter((x) => x.side === "buy").length,
    sells: t.filter((x) => x.side === "sell").length,
    buyUsd: priced.filter((x) => x.side === "buy").reduce((a, x) => a + x.usdValue!, 0),
    sellUsd: priced.filter((x) => x.side === "sell").reduce((a, x) => a + x.usdValue!, 0),
    realizedPnl: sells.length ? sells.reduce((a, x) => a + x.realizedPnlUsd!, 0) : null,
    unpriced: t.length - priced.length,
  };
  const tokens = [...new Map(p.trades.map((x) => [x.token.address, x.token])).values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
  const span = t.length ? t[0]!.timestamp - t[t.length - 1]!.timestamp : 0;
  const bucket = (ts: number) => new Date(ts * 1000).toISOString().slice(0, span > 400 * 86400 ? 7 : 10);
  const tl = new Map<string, { period: string; buys: number; sells: number; buyUsd: number; sellUsd: number; pnl: number }>();
  for (const x of t) {
    const k = bucket(x.timestamp);
    const e = tl.get(k) ?? { period: k, buys: 0, sells: 0, buyUsd: 0, sellUsd: 0, pnl: 0 };
    if (x.side === "buy") { e.buys++; e.buyUsd += x.usdValue ?? 0; } else { e.sells++; e.sellUsd += x.usdValue ?? 0; e.pnl += x.realizedPnlUsd ?? 0; }
    tl.set(k, e);
  }
  const timeline = [...tl.values()].sort((a, b) => a.period.localeCompare(b.period));
  const start = (q.page - 1) * q.pageSize;
  return ok({ trades: t.slice(start, start + q.pageSize), total: t.length, page: q.page, pageSize: q.pageSize, aggregate: agg, tokens, timeline });
});
