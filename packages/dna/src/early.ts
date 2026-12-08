import type { EarlyEntryReport, EntryAnalysis, Position, PricePoint, PriceRequest, Trade } from "./types";
import { DAY, median } from "./util";

export const EARLY_CRITERIA = {
  /** An entry is "early" when it happens within this many days of the token's first recorded market price. */
  earlyWindowDays: 14,
  /** An entry is a "hit" when price rises at least this much within the horizon. */
  hitThreshold: 0.5,
  horizonDays: 30,
} as const;

export interface EarlyInputs {
  historical: (asset: string, ts: number) => PricePoint | undefined;
  firstRecorded: Map<string, number>;
  volumeChange: Map<string, number>;
  now: number;
}

/** First buy of each position: the entry we evaluate. */
export function entryTrades(positions: Position[], trades: Trade[]): Trade[] {
  const firstBuy = new Map<string, Trade>();
  for (const t of trades) if (t.side === "buy" && !firstBuy.has(t.positionId)) firstBuy.set(t.positionId, t);
  return positions.map((p) => firstBuy.get(p.id)).filter((t): t is Trade => Boolean(t));
}

/** Market-price requests needed to evaluate entries: −7d, 0, +1d, +7d, +30d (only past timestamps). */
export function entryPriceRequests(entries: Trade[], now: number): PriceRequest[] {
  const out: PriceRequest[] = [];
  for (const e of entries) {
    for (const off of [-7, 0, 1, 7, 30]) {
      const ts = e.timestamp + off * DAY;
      if (ts <= now) out.push({ asset: e.token.address, timestamp: ts });
    }
  }
  return out;
}

export function exitPriceRequests(trades: Trade[], now: number): PriceRequest[] {
  return trades.filter((t) => t.side === "sell" && t.timestamp + 7 * DAY <= now).flatMap((t) => [
    { asset: t.token.address, timestamp: t.timestamp },
    { asset: t.token.address, timestamp: t.timestamp + 7 * DAY },
  ]);
}

/**
 * Early entry detection. For each position's first buy:
 *   token age at entry = entry time − first recorded market price of the token
 *   forward change     = market price at +1/7/30d ÷ market price at entry − 1
 * Market prices on both ends come from the same source so the change is not
 * distorted by execution slippage. An entry is early if the token was younger
 * than `earlyWindowDays`; it is a hit if the price rose ≥ `hitThreshold`
 * within `horizonDays` (or within 7d if 30d have not elapsed yet).
 */
export function analyzeEarlyEntries(positions: Position[], trades: Trade[], inp: EarlyInputs): EarlyEntryReport {
  const c = EARLY_CRITERIA;
  const entries: EntryAnalysis[] = entryTrades(positions, trades).map((t) => {
    const a = t.token.address;
    const p0 = inp.historical(a, t.timestamp)?.usd ?? t.priceUsd ?? null;
    const at = (d: number) => {
      const ts = t.timestamp + d * DAY;
      if (ts > inp.now) return null;
      const p = inp.historical(a, ts)?.usd;
      return p !== undefined && p0 ? p / p0 - 1 : null;
    };
    const pre = inp.historical(a, t.timestamp - 7 * DAY)?.usd;
    const first = inp.firstRecorded.get(a);
    const age = first !== undefined ? Math.max(0, t.timestamp - first) : null;
    const change7d = at(7);
    const change30d = at(30);
    const early = age !== null && age <= c.earlyWindowDays * DAY;
    const best = change30d ?? change7d;
    return {
      positionId: t.positionId,
      token: t.token,
      hash: t.hash,
      timestamp: t.timestamp,
      entryPriceUsd: t.priceUsd,
      tokenAgeAtEntrySeconds: age,
      preEntryChange7d: pre && p0 ? p0 / pre - 1 : null,
      change1d: at(1),
      change7d,
      change30d,
      volumeChange7d: inp.volumeChange.get(`${a}@${t.timestamp}`) ?? null,
      early,
      hit: best !== null && best >= c.hitThreshold,
    };
  });
  const evaluated = entries.filter((e) => (e.change30d ?? e.change7d) !== null);
  const earlyEntries = entries.filter((e) => e.early);
  const hits = evaluated.filter((e) => e.hit);
  const ages = entries.map((e) => e.tokenAgeAtEntrySeconds).filter((x): x is number => x !== null);
  const c30 = entries.map((e) => e.change30d).filter((x): x is number => x !== null);
  return {
    entries,
    evaluated: evaluated.length,
    earlyEntries: earlyEntries.length,
    hits: hits.length,
    hitRate: evaluated.length ? hits.length / evaluated.length : null,
    medianTokenAgeDays: ages.length ? median(ages)! / DAY : null,
    medianChange30d: median(c30),
    volumeDataAvailable: entries.some((e) => e.volumeChange7d !== null),
    criteria: { ...c },
  };
}
