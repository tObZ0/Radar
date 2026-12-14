/** Formatting for exact base-unit rune amounts (decimal strings) and other figures. */

export function toUnits(raw: string | bigint | null | undefined, divisibility: number): number {
  if (raw === null || raw === undefined) return 0;
  const s = typeof raw === "bigint" ? raw.toString() : raw;
  if (!divisibility) return Number(s);
  return Number(s) / 10 ** divisibility;
}

/** Exact decimal rendering of a base-unit amount (no float rounding). */
export function exactUnits(raw: string, divisibility: number): string {
  const neg = raw.startsWith("-");
  let s = neg ? raw.slice(1) : raw;
  if (divisibility > 0) {
    s = s.padStart(divisibility + 1, "0");
    const int = s.slice(0, -divisibility), frac = s.slice(-divisibility).replace(/0+$/, "");
    s = `${BigInt(int).toLocaleString("en-US")}${frac ? "." + frac : ""}`;
  } else s = BigInt(s || "0").toLocaleString("en-US");
  return (neg ? "-" : "") + s;
}

const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const intFmt = new Intl.NumberFormat("en-US");

export function compact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (Math.abs(n) < 1000) return n % 1 === 0 ? intFmt.format(n) : n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return compactFmt.format(n);
}

export function amount(raw: string | null | undefined, divisibility: number, symbol?: string | null): string {
  if (raw === null || raw === undefined) return "—";
  const v = toUnits(raw, divisibility);
  return `${compact(v)}${symbol ? " " + symbol : ""}`;
}

export const int = (n: number | null | undefined) => (n === null || n === undefined ? "—" : intFmt.format(n));

export function pct(x: number | null | undefined, digits = 2): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  const v = x * 100;
  if (v !== 0 && Math.abs(v) < 10 ** -digits) return `${v < 0 ? ">-" : "<"}${(10 ** -digits).toFixed(digits)}%`;
  return `${v.toFixed(digits)}%`;
}

export function signedPct(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(digits)}%`;
}

export function sats(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (Math.abs(n) >= 1e6) return `${compact(n / 1e8)} BTC`;
  return `${compact(n)} sats`;
}

export function usd(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 10 ? 2 : 0 });
}

export function short(s: string, head = 8, tail = 6): string {
  return s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`;
}

export function ago(iso: string | Date | null | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const t = typeof iso === "string" ? Date.parse(iso) : iso.getTime();
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

export function walletKind(owner: string): "address" | "script" {
  return owner.startsWith("script:") ? "script" : "address";
}

/** When a rune was etched. The protocol's genesis rune (UNCOMMON•GOODS, 1:0) is hard-coded, not etched in a block. */
export function etchedAgo(r: { id: string; etchedAt: string }): string {
  return r.id === "1:0" ? "protocol genesis" : ago(r.etchedAt);
}
