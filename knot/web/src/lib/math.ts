import { formatUnits, parseUnits } from "viem";

const Q96 = 2n ** 96n;
export const PIPS = 1_000_000n;
export const BPS = 10_000n;
export const MIN_SQRT_PRICE = 4295128739n;
export const MAX_SQRT_PRICE = 1461446703485210103287273052203988822378723970342n;

export function sqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

/** Parse a user-typed decimal. Returns undefined for anything that is not a positive number. */
export function parseAmount(text: string, decimals: number): bigint | undefined {
  const t = text.trim();
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return undefined;
  if ((t.split(".")[1] ?? "").length > decimals) return undefined;
  const value = parseUnits(t, decimals);
  return value > 0n ? value : undefined;
}

/** "1 ETH = `price` tokens" to the pool's sqrtPriceX96 (ETH is always currency0). */
export function priceToSqrtX96(price: string, tokenDecimals: number): bigint | undefined {
  const scaled = parseAmount(price, 36);
  if (!scaled) return undefined;
  const result = sqrt((scaled * 10n ** BigInt(tokenDecimals) * 2n ** 192n) / 10n ** 54n);
  return result > MIN_SQRT_PRICE && result < MAX_SQRT_PRICE ? result : undefined;
}

/** Token units per 1 ETH at a sqrtPriceX96. */
export function tokensPerEth(sqrtPriceX96: bigint): bigint {
  return (sqrtPriceX96 * sqrtPriceX96 * 10n ** 18n + 2n ** 191n) / 2n ** 192n;
}

/** Amounts behind `liquidity` at the current price. Exact for full-range, "virtual" otherwise. */
export function depth(liquidity: bigint, sqrtPriceX96: bigint): { eth: bigint; token: bigint } {
  if (sqrtPriceX96 === 0n) return { eth: 0n, token: 0n };
  return { eth: (liquidity * Q96) / sqrtPriceX96, token: (liquidity * sqrtPriceX96) / Q96 };
}

export function tokenForEth(eth: bigint, sqrtPriceX96: bigint): bigint {
  return (eth * sqrtPriceX96 * sqrtPriceX96) / 2n ** 192n;
}

/** The ETH fee that crosses for an exact-input swap. Mirrors KnotHook. */
export function crossingFee(buyToken: boolean, amountIn: bigint, amountOut: bigint, crossFeePips: number): bigint {
  const rate = BigInt(crossFeePips);
  return buyToken ? (amountIn * rate) / PIPS : (amountOut * rate) / (PIPS - rate);
}

export function lessBps(amount: bigint, bps: bigint): bigint {
  return (amount * (BPS - bps)) / BPS;
}

/** Up to `digits` significant digits, never rounding a real amount down to zero. */
export function formatAmount(value: bigint, decimals: number, digits = 6): string {
  const [whole, fraction = ""] = formatUnits(value, decimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (!fraction) return grouped;
  const wholeDigits = whole === "0" ? 0 : whole.length;
  const leadingZeros = wholeDigits === 0 ? fraction.length - fraction.replace(/^0+/, "").length : 0;
  const keep = Math.max(leadingZeros + digits - wholeDigits, 0);
  const cut = fraction.slice(0, keep).replace(/0+$/, "");
  return cut ? `${grouped}.${cut}` : grouped;
}

export const formatPips = (pips: number) => `${Number((pips / 10_000).toFixed(4))}%`;
export const formatShare = (bps: number) => `${bps / 100}%`;
export const shortHex = (hex: string) => `${hex.slice(0, 6)}…${hex.slice(-4)}`;
