import "server-only";

/**
 * Plan limits. $RADAR holder tiers are not active until a token address is
 * configured and the tier logic is enabled; until then everyone gets FREE.
 */
export const LIMITS = {
  FREE: { watchlists: 10, watchlistItems: 200, alertRules: 25 },
} as const;

export function limitsFor(_userId: string) {
  return LIMITS.FREE;
}
