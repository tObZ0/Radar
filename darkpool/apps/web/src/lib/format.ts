import { formatUnits } from "viem";

export function fmtAmount(v: bigint | undefined | null, decimals: number, maxFrac = 4): string {
  if (v === undefined || v === null) return "—";
  const s = formatUnits(v, decimals);
  const [i, f = ""] = s.split(".");
  const int = BigInt(i!.replace("-", "")).toLocaleString("en-US");
  const frac = f.slice(0, maxFrac).replace(/0+$/, "");
  return `${s.startsWith("-") ? "-" : ""}${int}${frac ? "." + frac : ""}`;
}

export function fmtNum(n: number | undefined | null, maxFrac = 2): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { maximumFractionDigits: maxFrac });
}

export function fmtPriceX18(px: bigint | string | undefined | null, baseDecimals = 18, quoteDecimals = 6): string {
  if (px === undefined || px === null) return "—";
  const p = typeof px === "string" ? BigInt(px) : px;
  return fmtAmount((p * 10n ** BigInt(baseDecimals)) / 10n ** 18n, quoteDecimals, 4);
}

export function short(a?: string, n = 4): string {
  if (!a) return "";
  return `${a.slice(0, 2 + n)}…${a.slice(-n)}`;
}

export function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
