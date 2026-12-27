// Integer pricing maths. Mirrors CurveMarket.sol, FairMarket.sol and Uniswap V2 exactly;
// test/contracts/launch.test.ts checks the two against each other.

export const WAD = 10n ** 18n;
export const SUPPLY = 1_000_000_000n * WAD;
export const CURVE_SALE = 800_000_000n * WAD;
export const FAIR_SALE = 500_000_000n * WAD;
export const FAIR_SHARES = 1_000n;
export const TOKENS_PER_SHARE = FAIR_SALE / FAIR_SHARES;
export const VIRTUAL_TOKENS = (3_200_000_000n * WAD) / 3n;
export const FEE_BPS = 100n;
export const CREATOR_SHARE_BPS = 3_000n;
export const BPS = 10_000n;

export type Kind = "taxfree" | "taxed" | "fair";
export interface MarketState { kind: Kind; target: bigint; raised: bigint; sold: bigint }

const ceilDiv = (a: bigint, b: bigint) => (a === 0n ? 0n : (a - 1n) / b + 1n);
export const saleSupply = (kind: Kind) => (kind === "fair" ? FAIR_SALE : CURVE_SALE);

export function splitFee(fee: bigint) {
  const creatorFee = (fee * CREATOR_SHARE_BPS) / BPS;
  return { creatorFee, platformFee: fee - creatorFee };
}

export interface TradeQuote { quoteAmount: bigint; tokenAmount: bigint; fee: bigint; raised: bigint; sold: bigint; refund: bigint }

export function curveBuy(s: MarketState, quoteIn: bigint): TradeQuote {
  let gross = quoteIn;
  let fee = (gross * FEE_BPS) / BPS;
  const x = s.target / 3n + s.raised;
  const y = VIRTUAL_TOKENS - s.sold;
  const remaining = CURVE_SALE - s.sold;
  let out = (y * (gross - fee)) / (x + gross - fee);
  if (out >= remaining) {
    out = remaining;
    const exact = ceilDiv(ceilDiv(x * remaining, y - remaining) * BPS, BPS - FEE_BPS);
    if (exact < gross) gross = exact;
    fee = (gross * FEE_BPS) / BPS;
  }
  return { quoteAmount: gross, tokenAmount: out, fee, raised: s.raised + gross - fee, sold: s.sold + out, refund: quoteIn - gross };
}

export function curveSell(s: MarketState, tokensIn: bigint): TradeQuote {
  const x = s.target / 3n + s.raised;
  const y = VIRTUAL_TOKENS - s.sold;
  let gross = (x * tokensIn) / (y + tokensIn);
  if (gross > s.raised) gross = s.raised;
  const fee = (gross * FEE_BPS) / BPS;
  return { quoteAmount: gross - fee, tokenAmount: tokensIn, fee, raised: s.raised - gross, sold: s.sold - tokensIn, refund: 0n };
}

export const sharePrice = (target: bigint) => target / FAIR_SHARES;

export function fairBuy(s: MarketState, shares: bigint): TradeQuote {
  const cost = shares * sharePrice(s.target);
  const fee = (cost * FEE_BPS) / BPS;
  const tokenAmount = shares * TOKENS_PER_SHARE;
  return { quoteAmount: cost + fee, tokenAmount, fee, raised: s.raised + cost, sold: s.sold + tokenAmount, refund: 0n };
}

export function fairSell(s: MarketState, shares: bigint): TradeQuote {
  const gross = shares * sharePrice(s.target);
  const fee = (gross * FEE_BPS) / BPS;
  const tokenAmount = shares * TOKENS_PER_SHARE;
  return { quoteAmount: gross - fee, tokenAmount, fee, raised: s.raised - gross, sold: s.sold - tokenAmount, refund: 0n };
}

/** Uniswap V2 output, 0.3% pool fee included. */
export function poolOut(amountIn: bigint, reserveIn: bigint, reserveOut: bigint): bigint {
  if (amountIn <= 0n || reserveIn <= 0n) return 0n;
  const withFee = amountIn * 997n;
  return (withFee * reserveOut) / (reserveIn * 1000n + withFee);
}

export function poolBuy(poolQuote: bigint, poolToken: bigint, quoteIn: bigint, buyTaxBps: number) {
  const gross = poolOut(quoteIn, poolQuote, poolToken);
  const tax = (gross * BigInt(buyTaxBps)) / BPS;
  return { tokenAmount: gross - tax, tax, poolQuote: poolQuote + quoteIn, poolToken: poolToken - gross };
}

export function poolSell(poolQuote: bigint, poolToken: bigint, tokensIn: bigint, sellTaxBps: number) {
  const tax = (tokensIn * BigInt(sellTaxBps)) / BPS;
  const net = tokensIn - tax;
  const quoteAmount = poolOut(net, poolToken, poolQuote);
  return { quoteAmount, tax, poolQuote: poolQuote - quoteAmount, poolToken: poolToken + net };
}

/** Spot price in quote per token, as a wad. */
export function spotPrice(s: MarketState & { graduated: boolean; poolQuote: bigint; poolToken: bigint }): bigint {
  if (s.graduated) return s.poolToken === 0n ? 0n : (s.poolQuote * WAD) / s.poolToken;
  if (s.kind === "fair") return (sharePrice(s.target) * WAD) / TOKENS_PER_SHARE;
  return ((s.target / 3n + s.raised) * WAD) / (VIRTUAL_TOKENS - s.sold);
}

export const progressBps = (kind: Kind, sold: bigint) => Number((sold * BPS) / saleSupply(kind));
