import { isAddress } from '@sealpad/core';

const feeWallet = process.env.NEXT_PUBLIC_SEALPAD_FEE_WALLET?.trim();
/** Receives Sealpad's share of Meteora trading fees. Unset or invalid: creators get that share too. */
export const FEE_WALLET = isAddress(feeWallet) ? feeWallet : undefined;

/** Meteora launch settings. They cannot be changed for a coin that is already launched. */
export const METEORA_DEFAULTS = {
  /** SOL that buyers put in before the curve is full and moves to a Meteora DAMM v2 pool. */
  curveFullAtSol: 197.4,
  /** Share of the supply kept for that pool; the rest is sold on the curve. */
  poolSupplyPercent: 20.5,
  /** Total cost of a trade, on the curve and in the pool. */
  tradingFeeBps: 300,
  /** Creator's share of what is left after Meteora's part, and of the locked liquidity. */
  creatorPercent: FEE_WALLET ? 87 : 100,
};

/** Meteora takes a fifth of every trading fee. */
const METEORA_PERCENT = 20;
const total = METEORA_DEFAULTS.tradingFeeBps / 100;
const afterMeteora = (total * (100 - METEORA_PERCENT)) / 100;
const round = (x: number) => Number(x.toFixed(3));

/** Each party's share of a trade, in percent. */
export const FEE_SPLIT = {
  total,
  creator: round((afterMeteora * METEORA_DEFAULTS.creatorPercent) / 100),
  sealpad: round((afterMeteora * (100 - METEORA_DEFAULTS.creatorPercent)) / 100),
  meteora: round((total * METEORA_PERCENT) / 100),
};
