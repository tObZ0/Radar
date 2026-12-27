import { formatEther, parseEther } from "viem";

export const toNum = (wei: string | bigint) => Number(formatEther(BigInt(wei)));
export function amount(n: number, digits = 4): string {
  if (!Number.isFinite(n) || n === 0) return "0";
  const a = Math.abs(n);
  if (a >= 1e6) return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format(n);
  if (a >= 1000) return new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n);
  if (a >= 1) return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(n);
  return new Intl.NumberFormat("en", { maximumSignificantDigits: digits }).format(n);
}
/** Small prices as 0.0₆123 so the significant digits stay readable. */
export function price(n: number): string {
  if (!n) return "0";
  if (n >= 0.001) return amount(n);
  const exp = Math.floor(Math.log10(n));
  const zeros = -exp - 1;
  const digits = Math.round(n * 10 ** (zeros + 4)).toString().replace(/0+$/, "") || "0";
  const sub = String(zeros).replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);
  return `0.0${sub}${digits}`;
}
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** Rounds down, so nothing reads as 100% before it is. */
export const pct = (bps: number) => (bps <= 0 ? "0%" : bps >= 10_000 ? "100%" : `${(Math.floor(bps / 10) / 10).toFixed(1)}%`);
export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
/** Parses user input to wei. Returns null for anything that is not a plain non-negative number. */
export function parseAmount(s: string): bigint | null {
  const v = s.trim().replace(/,/g, "");
  if (!/^\d{0,15}(\.\d{0,18})?$/.test(v) || v === "" || v === ".") return null;
  return parseEther(v as `${number}`);
}
