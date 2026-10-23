export interface SwapPoint {
  ts: number;
  a0: bigint; // pool-perspective signed amounts
  a1: bigint;
  usd: number | null;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

/**
 * Build OHLC candles of base priced in quote from swap execution prices
 * (|quote amount| / |base amount|), plus per-bucket USD volume when known.
 */
export function buildCandles(points: SwapPoint[], o: { baseIs0: boolean; baseDecimals: number; quoteDecimals: number; bucketSec: number }) {
  const candles: Candle[] = [];
  const volume: { time: number; value: number }[] = [];
  const abs = (x: bigint) => (x < 0n ? -x : x);
  for (const p of points) {
    const b = abs(o.baseIs0 ? p.a0 : p.a1);
    const q = abs(o.baseIs0 ? p.a1 : p.a0);
    if (b === 0n || q === 0n) continue;
    const price = Number(q) / 10 ** o.quoteDecimals / (Number(b) / 10 ** o.baseDecimals);
    if (!Number.isFinite(price) || price <= 0) continue;
    const t = Math.floor(p.ts / o.bucketSec) * o.bucketSec;
    const last = candles.at(-1);
    if (last && last.time === t) {
      last.high = Math.max(last.high, price);
      last.low = Math.min(last.low, price);
      last.close = price;
    } else candles.push({ time: t, open: price, high: price, low: price, close: price });
    if (p.usd != null) {
      const v = volume.at(-1);
      if (v && v.time === t) v.value += p.usd;
      else volume.push({ time: t, value: p.usd });
    }
  }
  return { candles, volume };
}
