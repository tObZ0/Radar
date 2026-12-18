import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

export const fmtInt = (n: number | string | bigint | null | undefined) => {
  if (n === null || n === undefined || n === "") return "—";
  const s = String(n);
  const [i, f] = s.split(".");
  const neg = i!.startsWith("-");
  const body = (neg ? i!.slice(1) : i!).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + body + (f ? `.${f}` : "");
};

export const fmtBtc = (sats: number | string | bigint | null | undefined, digits = 8) => {
  if (sats === null || sats === undefined) return "—";
  const v = Number(sats) / 1e8;
  return `${v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 2 : digits })} BTC`;
};

/** Base units → display amount using rune divisibility, exact (string math). */
export function fmtRune(raw: string | number | bigint | null | undefined, div: number): string {
  if (raw === null || raw === undefined) return "—";
  if (!/^-?\d+(\.0*)?$/.test(String(raw))) return String(raw); // never reinterpret exponent or malformed input
  const s = BigInt(String(raw).split(".")[0]!).toString();
  if (div === 0) return fmtInt(s);
  const p = s.padStart(div + 1, "0");
  const int = p.slice(0, p.length - div);
  const frac = p.slice(p.length - div).replace(/0+$/, "");
  return fmtInt(int) + (frac ? `.${frac.slice(0, 8)}${frac.length > 8 ? "…" : ""}` : "");
}

export const fmtCompact = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined || !Number.isFinite(n) ? "—" : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: digits }).format(n);

export const fmtBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);

export const fmtHashrate = (hps: number | null | undefined) => {
  if (!hps) return "—";
  const units = ["H/s", "kH/s", "MH/s", "GH/s", "TH/s", "PH/s", "EH/s", "ZH/s"];
  let i = 0;
  let v = hps;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
};

export const short = (h: string | null | undefined, n = 6) => (!h ? "—" : h.length > n * 2 + 1 ? `${h.slice(0, n)}…${h.slice(-n)}` : h);

export function timeAgo(t: string | number | Date | null | undefined) {
  if (t === null || t === undefined) return "—";
  const ms = typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : new Date(t).getTime();
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export const fmtTime = (t: string | Date | null | undefined) =>
  t ? new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "—";
export const fmtDateTime = (t: string | Date | null | undefined) =>
  t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "—";

export const U128_MAX_STR = "340282366920938463463374607431768211455";
export const fmtCap = (cap: string) => (cap === U128_MAX_STR ? "unlimited" : fmtInt(cap));
