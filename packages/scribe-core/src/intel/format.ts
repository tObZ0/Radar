export const formatInt = (n: number | string | bigint) => {
  const s = typeof n === "string" ? n : n.toString();
  const neg = s.startsWith("-");
  const d = (neg ? s.slice(1) : s).split(".")[0]!;
  return (neg ? "-" : "") + d.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};

/** Base units → decimal string using rune divisibility (exact, no float). */
export function formatRuneAmount(raw: string | bigint, divisibility: number): string {
  const s = BigInt(raw).toString();
  if (divisibility === 0) return formatInt(s);
  const padded = s.padStart(divisibility + 1, "0");
  const int = padded.slice(0, padded.length - divisibility);
  const frac = padded.slice(padded.length - divisibility).replace(/0+$/, "");
  return frac ? `${formatInt(int)}.${frac}` : formatInt(int);
}

export function formatBtc(sats: string | bigint | number, digits = 8): string {
  const v = Number(BigInt(typeof sats === "number" ? Math.round(sats) : sats)) / 1e8;
  return `${v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 2 : digits })} BTC`;
}

export const shortHash = (h: string, n = 6) => (h.length > 2 * n + 1 ? `${h.slice(0, n)}…${h.slice(-n)}` : h);
