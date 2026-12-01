import { formatUnits } from "viem";

export function shortHex(value: string, head = 6, tail = 4) {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

/** Human amount with up to `maxFraction` significant fraction digits, never in scientific notation. */
export function formatAmount(value: bigint, decimals: number, maxFraction = 6) {
  const neg = value < 0n;
  const s = formatUnits(neg ? -value : value, decimals);
  const [int, frac = ""] = s.split(".");
  const intFmt = BigInt(int!).toLocaleString("en-US");
  let f = frac.slice(0, maxFraction).replace(/0+$/, "");
  if (!f && frac && /[1-9]/.test(frac) && value !== 0n && BigInt(int!) === 0n) {
    return `${neg ? "-" : ""}<0.${"0".repeat(maxFraction - 1)}1`;
  }
  return `${neg ? "-" : ""}${intFmt}${f ? `.${f}` : ""}`;
}

export function timeAgo(ms: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
