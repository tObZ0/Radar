import { parseUnits, formatUnits } from "viem";

/** priceX18 (quote atoms per 1e18 base atoms) from a human price, e.g. "41.25" USDC per WHYPE. */
export function priceToX18(price: string, baseDecimals: number, quoteDecimals: number): bigint {
  // quote atoms per 1 whole base = price * 10^qd; per 1e18 base atoms = that * 1e18 / 10^bd
  return (parseUnits(price, quoteDecimals) * 10n ** 18n) / 10n ** BigInt(baseDecimals);
}

export function x18ToPrice(px: bigint, baseDecimals: number, quoteDecimals: number): string {
  return formatUnits((px * 10n ** BigInt(baseDecimals)) / 10n ** 18n, quoteDecimals);
}

export interface LimitOrderInput {
  side: "buy" | "sell"; // relative to base
  size: string; // base units, human
  limitPrice: string; // quote per base, human
  baseDecimals: number;
  quoteDecimals: number;
}

/** sellAmount / minBuyAmount for a limit order. Buy: spend size*limit quote for >= size base. */
export function limitAmounts(i: LimitOrderInput): { sellAmount: bigint; minBuyAmount: bigint; maxBuyAmount: bigint } {
  const base = parseUnits(i.size, i.baseDecimals);
  const px = priceToX18(i.limitPrice, i.baseDecimals, i.quoteDecimals);
  if (base <= 0n || px <= 0n) throw new Error("size and price must be positive");
  if (i.side === "sell") {
    const quoteMin = (base * px + 10n ** 18n - 1n) / 10n ** 18n; // round up: never sell below the limit
    return { sellAmount: base, minBuyAmount: quoteMin, maxBuyAmount: 0n };
  }
  const quoteMax = (base * px) / 10n ** 18n; // round down: never pay above the limit
  if (quoteMax === 0n) throw new Error("order too small");
  // Buy exactly `size`: price improvement leaves unspent budget instead of buying more than asked.
  return { sellAmount: quoteMax, minBuyAmount: base, maxBuyAmount: base };
}
