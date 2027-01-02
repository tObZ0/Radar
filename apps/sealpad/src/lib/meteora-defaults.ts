/**
 * Meteora launch settings. Meteora needs a pool configuration account; each
 * launch creates its own, controlled by the creator, so Sealpad takes no fee.
 */
export const METEORA_DEFAULTS = {
  /** SOL value of the whole supply at the first trade. */
  startMarketCapSol: 30,
  /** SOL value at which the curve completes and moves to a Meteora DAMM v2 pool. */
  endMarketCapSol: 400,
  tradingFeeBps: 100,
};
