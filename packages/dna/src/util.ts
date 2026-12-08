export const DAY = 86_400;
export const HOUR = 3_600;

export const lc = (s: string) => s.toLowerCase();

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function mean(xs: number[]): number | null {
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function weightedMean(pairs: { v: number; w: number }[]): number | null {
  const tw = pairs.reduce((a, p) => a + p.w, 0);
  if (!(tw > 0)) return null;
  return pairs.reduce((a, p) => a + p.v * p.w, 0) / tw;
}

export function stdev(xs: number[]): number | null {
  const m = mean(xs);
  if (m === null || xs.length < 2) return null;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Coefficient of variation; null for < 2 samples or zero mean. */
export function cv(xs: number[]): number | null {
  const m = mean(xs);
  const s = stdev(xs);
  if (m === null || s === null || m === 0) return null;
  return s / Math.abs(m);
}

/** Least-squares slope of y over x. */
export function slope(points: { x: number; y: number }[]): number | null {
  if (points.length < 3) return null;
  const mx = mean(points.map((p) => p.x))!;
  const my = mean(points.map((p) => p.y))!;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) ** 2;
  }
  return den === 0 ? null : num / den;
}

export const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));

/** Linear map of x from [a,b] onto [0,100], clamped. */
export function scale(x: number, a: number, b: number): number {
  if (a === b) return x >= b ? 100 : 0;
  return clamp(((x - a) / (b - a)) * 100);
}

/**
 * Shrink a raw score toward a neutral 50 when the sample is small:
 *   score = 50 + (raw − 50) · n / (n + k)
 * With k = 10, a wallet needs ~10 observations before half the raw signal counts.
 */
export function shrink(raw: number, n: number, k = 10): number {
  return 50 + (raw - 50) * (n / (n + k));
}

/** Integer-string raw units → decimal number. Precision loss beyond ~15 significant digits is acceptable for analytics. */
export function toUnits(raw: string, decimals: number): number {
  if (!raw || raw === "0") return 0;
  const neg = raw.startsWith("-");
  const s = (neg ? raw.slice(1) : raw).replace(/^0+/, "") || "0";
  let v: number;
  if (decimals === 0) v = Number(s);
  else if (s.length <= decimals) v = Number("0." + s.padStart(decimals, "0"));
  else v = Number(s.slice(0, s.length - decimals) + "." + s.slice(s.length - decimals));
  return neg ? -v : v;
}

export const dayKey = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);
export const monthKey = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 7);

/** Hour bucket used for price lookups; engine and price sources must agree on it. */
export const hourBucket = (ts: number) => Math.floor(ts / HOUR) * HOUR;
export const priceKey = (asset: string, ts: number) => `${asset}@${hourBucket(ts)}`;

export function pct(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "n/a";
  return `${(n * 100).toFixed(digits)}%`;
}

export function fmtUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "n/a";
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toFixed(a < 10 ? 2 : 0)}`;
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "n/a";
  if (seconds < HOUR) return `${Math.max(1, Math.round(seconds / 60))}m`;
  if (seconds < DAY) return `${(seconds / HOUR).toFixed(1)}h`;
  if (seconds < 60 * DAY) return `${(seconds / DAY).toFixed(1)}d`;
  return `${(seconds / (30 * DAY)).toFixed(1)}mo`;
}

/** Deterministic PRNG (mulberry32) for demo data and tests. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
