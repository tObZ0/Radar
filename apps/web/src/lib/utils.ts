import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

export function shortAddr(a?: string | null, n = 4) {
  if (!a) return "—";
  return `${a.slice(0, 2 + n)}…${a.slice(-n)}`;
}

export function fmtUsd(v: number | null | undefined, opts: { compact?: boolean } = {}) {
  if (v == null || !Number.isFinite(v)) return "—";
  if (opts.compact && Math.abs(v) >= 1e4) return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(v);
  if (Math.abs(v) > 0 && Math.abs(v) < 0.01) return `$${v.toPrecision(3)}`;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: Math.abs(v) < 1 ? 6 : 2 }).format(v);
}

export function fmtNum(v: number | null | undefined, digits = 4) {
  if (v == null || !Number.isFinite(v)) return "—";
  if (Math.abs(v) >= 1e6) return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v);
  if (Math.abs(v) > 0 && Math.abs(v) < 1e-4) return v.toExponential(2);
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(v);
}

export function fmtPct(v: number | null | undefined, digits = 2) {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

/** Raw integer units (string) → number. Precision loss beyond ~15 sig. digits is acceptable for display. */
export function units(raw: string | number | bigint | null | undefined, decimals: number | null | undefined) {
  if (raw == null || decimals == null) return null;
  const s = String(raw);
  const neg = s.startsWith("-");
  const d = (neg ? s.slice(1) : s).split(".")[0]!.padStart(decimals + 1, "0");
  const n = Number(`${d.slice(0, d.length - decimals)}.${d.slice(d.length - decimals)}`);
  return neg ? -n : n;
}

export function timeAgo(t: string | number | Date | null | undefined) {
  if (t == null) return "—";
  const ms = typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : new Date(t).getTime();
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 0) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function fmtDate(t: string | number | Date | null | undefined) {
  if (t == null) return "—";
  const ms = typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : new Date(t).getTime();
  return new Date(ms).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
