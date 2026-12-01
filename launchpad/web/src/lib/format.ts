import { formatEther } from "viem";

export function hype(wei: bigint | undefined | null, digits = 4) {
  if (wei === undefined || wei === null) return "—";
  const n = Number(formatEther(wei));
  return `${n.toLocaleString(undefined, { maximumFractionDigits: digits })} HYPE`;
}

export function compact(value: bigint, decimals = 18) {
  const n = Number(value) / 10 ** decimals;
  return Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 }).format(n);
}

export function short(a?: string | null, n = 4) {
  if (!a) return "—";
  return `${a.slice(0, 2 + n)}…${a.slice(-n)}`;
}

export function duration(seconds: bigint | number) {
  const s = Number(seconds);
  const d = Math.floor(s / 86400);
  if (d >= 1) return `${d} day${d === 1 ? "" : "s"}`;
  const h = Math.floor(s / 3600);
  if (h >= 1) return `${h} hour${h === 1 ? "" : "s"}`;
  return `${Math.max(0, Math.floor(s / 60))} min`;
}

export function dateTime(ts: bigint | number) {
  return new Date(Number(ts) * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function relative(ts: bigint | number) {
  const diff = Number(ts) - Date.now() / 1000;
  const abs = Math.abs(diff);
  const unit = abs >= 86400 ? "day" : abs >= 3600 ? "hour" : "minute";
  const val = Math.round(diff / (unit === "day" ? 86400 : unit === "hour" ? 3600 : 60));
  return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(val, unit);
}
