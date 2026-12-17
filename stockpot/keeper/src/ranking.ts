/**
 * Holder ranking for a payout round.
 *
 * Rule ("loyal balance"): a holder's weight for a round is the LOWEST balance they held at any point
 * during the round's window (the keeper uses a rolling window: the last hour). Buying right before a round
 * and selling right after earns nothing, because the balance at the start of the window was zero. Selling part of a bag mid-round lowers
 * the weight to what was kept. Anyone can recompute a round from the token's Transfer logs.
 */

export interface TransferLog {
  from: `0x${string}`;
  to: `0x${string}`;
  value: bigint;
  blockNumber: bigint;
  logIndex: number;
}

export interface RankedHolder {
  address: `0x${string}`;
  /** Lowest balance during the window: the payout weight. */
  loyalBalance: bigint;
  /** Balance at the end of the window, for display. */
  balance: bigint;
}

const ZERO = "0x0000000000000000000000000000000000000000";

export interface RankOptions {
  /** First block of the window (inclusive). Balances before it are the opening balances. */
  windowStart: bigint;
  /** Last block of the window (inclusive). Later transfers are ignored. */
  windowEnd: bigint;
  /** Addresses that never receive payouts: curve, vault, pools, vesting, burn. Compared case-insensitively. */
  exclude: readonly string[];
  /** Maximum holders paid per round (the vault caps this at 100). */
  limit?: number;
}

export function rankHolders(transfers: readonly TransferLog[], opts: RankOptions): RankedHolder[] {
  const limit = opts.limit ?? 100;
  const excluded = new Set([ZERO, ...opts.exclude].map((a) => a.toLowerCase()));
  const ordered = [...transfers]
    .filter((t) => t.blockNumber <= opts.windowEnd)
    .sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1));

  const balance = new Map<string, bigint>();
  const low = new Map<string, bigint>();
  let windowOpened = false;

  const openWindow = () => {
    // opening balance is the first candidate for the minimum
    for (const [addr, bal] of balance) low.set(addr, bal);
    windowOpened = true;
  };

  const apply = (addr: string, delta: bigint) => {
    const next = (balance.get(addr) ?? 0n) + delta;
    balance.set(addr, next);
    if (windowOpened) {
      const prev = low.get(addr);
      // an address first seen inside the window opened it with zero
      const floor = prev === undefined ? 0n : prev;
      low.set(addr, next < floor ? next : floor);
    }
  };

  for (const t of ordered) {
    if (!windowOpened && t.blockNumber >= opts.windowStart) openWindow();
    const from = t.from.toLowerCase();
    const to = t.to.toLowerCase();
    if (from !== ZERO) apply(from, -t.value);
    if (to !== ZERO) apply(to, t.value);
  }
  if (!windowOpened) openWindow();

  const ranked: RankedHolder[] = [];
  for (const [addr, loyal] of low) {
    if (loyal <= 0n || excluded.has(addr)) continue;
    ranked.push({ address: addr as `0x${string}`, loyalBalance: loyal, balance: balance.get(addr) ?? 0n });
  }
  ranked.sort((a, b) =>
    a.loyalBalance === b.loyalBalance ? (a.address < b.address ? -1 : 1) : a.loyalBalance > b.loyalBalance ? -1 : 1,
  );
  return ranked.slice(0, limit);
}

/** Applies slippage in basis points to a quoted amount. */
export function withSlippage(quoted: bigint, slippageBps: number): bigint {
  if (slippageBps < 0 || slippageBps > 10_000) throw new Error("slippage out of range");
  return (quoted * BigInt(10_000 - slippageBps)) / 10_000n;
}
