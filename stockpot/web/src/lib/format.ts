import { formatUnits } from "viem";

export function fmtEth(wei: bigint | undefined, digits = 4): string {
  if (wei === undefined) return "—";
  const n = Number(formatUnits(wei, 18));
  if (n === 0) return "0";
  if (n < 10 ** -digits) return `<${(10 ** -digits).toFixed(digits)}`;
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function fmtTokens(units: bigint | undefined, decimals = 18): string {
  if (units === undefined) return "—";
  const n = Number(formatUnits(units, decimals));
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

export function short(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function pct(part: bigint, whole: bigint): number {
  if (whole === 0n) return 0;
  return Number((part * 10_000n) / whole) / 100;
}

export function countdown(targetSec: number, nowSec: number): string {
  const s = Math.max(0, Math.floor(targetSec - nowSec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Mirrors the launchpad's curve: tokens out for an ETH amount after the fee. */
export function curveBuyOut(args: {
  virtualEth: bigint;
  virtualToken: bigint;
  realEth: bigint;
  tokensSold: bigint;
  curveSupply: bigint;
  value: bigint;
  feeBps: bigint;
}): bigint {
  const fee = (args.value * args.feeBps) / 10_000n;
  const ethR = args.virtualEth + args.realEth;
  const tokR = args.virtualToken - args.tokensSold;
  const k = args.virtualEth * args.virtualToken;
  const denom = ethR + args.value - fee;
  const out = tokR - (k + denom - 1n) / denom;
  const remaining = args.curveSupply - args.tokensSold;
  return out > remaining ? remaining : out;
}
