import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

export const short = (a: string, n = 6) => (a.length > 2 * n + 2 ? `${a.slice(0, n + 2)}…${a.slice(-4)}` : a);

export function fmtUsd(n: number | null | undefined, opts: { sign?: boolean; compact?: boolean } = {}): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : opts.sign && n > 0 ? "+" : "";
  if (opts.compact !== false && a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (opts.compact !== false && a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (opts.compact !== false && a >= 1e4) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toLocaleString("en-US", { maximumFractionDigits: a < 10 ? 2 : 0, minimumFractionDigits: a < 10 && a > 0 ? 2 : 0 })}`;
}

export function fmtPct(n: number | null | undefined, digits = 0, sign = false): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `${sign && n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n * 100).toFixed(digits)}%`;
}

export function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function fmtAmount(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  if (a >= 1) return n.toFixed(2);
  return n.toPrecision(3);
}

export function fmtDuration(s: number | null | undefined): string {
  if (s === null || s === undefined || !Number.isFinite(s)) return "—";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${(s / 3600).toFixed(1)}h`;
  if (s < 60 * 86400) return `${(s / 86400).toFixed(1)}d`;
  return `${(s / (30 * 86400)).toFixed(1)}mo`;
}

export function fmtDate(ts: number | string | null | undefined, withTime = false): string {
  if (ts === null || ts === undefined) return "—";
  const d = typeof ts === "number" ? new Date(ts * 1000) : new Date(ts);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}) });
}

export function timeAgo(ts: number | string | null | undefined): string {
  if (ts === null || ts === undefined) return "—";
  const t = typeof ts === "number" ? ts * 1000 : new Date(ts).getTime();
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(ts);
}

export const pnlClass = (n: number | null | undefined) => (n === null || n === undefined ? "text-muted" : n > 0 ? "text-up" : n < 0 ? "text-down" : "text-fg-2");
