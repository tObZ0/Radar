/** Pure statistics helpers. Inputs are raw bigint balances; outputs are floats in [0,1] unless noted. */

export function ratio(a: bigint, b: bigint, scale = 1_000_000n): number {
  if (b === 0n) return 0;
  return Number((a * scale) / b) / Number(scale);
}

export interface Concentration {
  holders: number;
  top1Share: number;
  top10Share: number;
  /** Herfindahl–Hirschman index (0..1) */
  hhi: number;
  /** Gini coefficient (0 equal .. 1 concentrated) */
  gini: number;
}

/** Concentration metrics of positive balances (order irrelevant). */
export function concentration(balances: bigint[]): Concentration {
  const b = balances.filter((x) => x > 0n).sort((x, y) => (x > y ? -1 : x < y ? 1 : 0));
  const n = b.length;
  if (n === 0) return { holders: 0, top1Share: 0, top10Share: 0, hhi: 0, gini: 0 };
  const total = b.reduce((s, x) => s + x, 0n);
  const shares = b.map((x) => ratio(x, total, 1_000_000_000n));
  const top10 = b.slice(0, 10).reduce((s, x) => s + x, 0n);
  const hhi = shares.reduce((s, x) => s + x * x, 0);
  // Gini on ascending values: G = Σ(2i − n − 1)·x_i / (n·Σx)
  const asc = [...shares].reverse();
  let num = 0;
  asc.forEach((x, i) => (num += (2 * (i + 1) - n - 1) * x));
  const gini = n > 1 ? num / (n * asc.reduce((s, x) => s + x, 0)) : 0;
  return { holders: n, top1Share: shares[0]!, top10Share: ratio(top10, total, 1_000_000_000n), hhi, gini: Math.max(0, gini) };
}

export interface Spike {
  current: number;
  mean: number;
  std: number;
  z: number;
  multiple: number;
}

/**
 * Compares the latest bucket to a trailing baseline. With a flat baseline
 * (std 0) the z-score is undefined, so `multiple` (current / mean) is what
 * callers should threshold on.
 */
export function spike(series: number[]): Spike | null {
  if (series.length < 4) return null;
  const current = series[series.length - 1]!;
  const base = series.slice(0, -1);
  const mean = base.reduce((s, x) => s + x, 0) / base.length;
  const std = Math.sqrt(base.reduce((s, x) => s + (x - mean) ** 2, 0) / base.length);
  const z = std > 0 ? (current - mean) / std : current > mean ? Infinity : 0;
  return { current, mean, std, z, multiple: mean > 0 ? current / mean : current > 0 ? Infinity : 0 };
}

/** Holder-count buckets by share of supply. */
export function distributionBuckets(balances: bigint[], supply: bigint) {
  const edges = [
    { label: "≥ 10%", min: 0.1 },
    { label: "1–10%", min: 0.01 },
    { label: "0.1–1%", min: 0.001 },
    { label: "0.01–0.1%", min: 0.0001 },
    { label: "< 0.01%", min: 0 },
  ];
  const out = edges.map((e) => ({ label: e.label, holders: 0, share: 0 }));
  for (const b of balances) {
    if (b <= 0n) continue;
    const sh = ratio(b, supply, 1_000_000_000n);
    const i = edges.findIndex((e) => sh >= e.min);
    out[i]!.holders++;
    out[i]!.share += sh;
  }
  return out;
}
