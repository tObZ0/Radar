import { formatUnits } from "viem";

/** Convert raw integer token units to a JS number for display/ratio math. */
export const toFloat = (raw: bigint | string, decimals: number): number => Number(formatUnits(BigInt(raw), decimals));

/** v2 spot price of `base` denominated in `quote`, from reserves. */
export function v2Price(reserveBase: bigint, baseDecimals: number, reserveQuote: bigint, quoteDecimals: number): number | null {
  if (reserveBase === 0n || reserveQuote === 0n) return null;
  return toFloat(reserveQuote, quoteDecimals) / toFloat(reserveBase, baseDecimals);
}

/**
 * v3 price of token0 in token1 from sqrtPriceX96, adjusted for decimals.
 * price = (sqrtP / 2^96)^2 * 10^(d0 - d1)
 */
export function v3PriceToken0InToken1(sqrtPriceX96: bigint, d0: number, d1: number): number | null {
  if (sqrtPriceX96 === 0n) return null;
  const s = Number(sqrtPriceX96) / 2 ** 96;
  return s * s * 10 ** (d0 - d1);
}
