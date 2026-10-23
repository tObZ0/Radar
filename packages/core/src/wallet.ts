import { getAddress, type Address, type PublicClient } from "viem";
import type { ChainConfig } from "@radar/chains";
import { erc20Abi } from "./abis";
import { withExplorer, type NormalizedTokenTransfer, type NormalizedTx } from "./providers";
import { toFloat } from "./units";

export interface TokenBalance {
  token: Address;
  symbol?: string;
  name?: string;
  decimals?: number;
  balance: string; // raw
  formatted: number | null;
}

export interface WalletOverview {
  chainId: number;
  address: Address;
  isContract: boolean;
  nativeBalance: string;
  nativeFormatted: number;
  nonce: number;
  blockNumber: string;
}

/** Native balance, nonce and code check straight from RPC. */
export async function getWalletOverview(chain: ChainConfig, client: PublicClient, address: Address): Promise<WalletOverview> {
  const [balance, nonce, code, block] = await Promise.all([
    client.getBalance({ address }),
    client.getTransactionCount({ address }),
    client.getCode({ address }),
    client.getBlockNumber(),
  ]);
  return {
    chainId: chain.id,
    address,
    isContract: !!code && code !== "0x",
    nativeBalance: balance.toString(),
    nativeFormatted: toFloat(balance, chain.nativeCurrency.decimals),
    nonce,
    blockNumber: block.toString(),
  };
}

/**
 * Current ERC-20 balances for tokens the wallet has interacted with. The token
 * set comes from the explorer's transfer history; balances are re-read live
 * via balanceOf so they reflect chain state, not explorer caches.
 */
export async function getTokenBalances(
  chain: ChainConfig,
  client: PublicClient,
  address: Address,
  transfers: NormalizedTokenTransfer[],
  extraTokens: Address[] = [],
): Promise<TokenBalance[]> {
  const meta = new Map<string, { symbol?: string; name?: string; decimals?: number; token: Address }>();
  for (const t of transfers) if (!meta.has(t.token.toLowerCase())) meta.set(t.token.toLowerCase(), { token: t.token, symbol: t.tokenSymbol, name: t.tokenName, decimals: t.tokenDecimals });
  for (const t of extraTokens) if (!meta.has(t.toLowerCase())) meta.set(t.toLowerCase(), { token: getAddress(t) });
  const list = [...meta.values()].slice(0, 100);
  const results = await Promise.allSettled(
    list.map((m) => client.readContract({ address: m.token, abi: erc20Abi, functionName: "balanceOf", args: [address] })),
  );
  return list
    .map((m, i) => {
      const r = results[i]!;
      if (r.status !== "fulfilled") return null;
      const bal = r.value;
      return { ...m, balance: bal.toString(), formatted: m.decimals != null ? toFloat(bal, m.decimals) : null };
    })
    .filter((b): b is TokenBalance & { balance: string } => b != null && b.balance !== "0");
}

export interface WalletActivity {
  provider: string;
  txs: NormalizedTx[];
  transfers: NormalizedTokenTransfer[];
  nextTxCursor?: string;
  nextTransferCursor?: string;
}

export async function getWalletActivity(chain: ChainConfig, address: Address, cursors: { tx?: string; transfer?: string } = {}): Promise<WalletActivity> {
  const { data, provider } = await withExplorer(chain, async (p) => {
    const [txs, transfers] = await Promise.all([p.txList(address, cursors.tx), p.tokenTransfers(address, { cursor: cursors.transfer })]);
    return { txs, transfers };
  });
  return {
    provider,
    txs: data.txs.items,
    transfers: data.transfers.items,
    nextTxCursor: data.txs.nextCursor,
    nextTransferCursor: data.transfers.nextCursor,
  };
}

export interface Counterparty {
  address: Address;
  interactions: number;
  sent: number;
  received: number;
}

/** Aggregate counterparties from tx + transfer history (only over the fetched window). */
export function summarizeCounterparties(self: Address, txs: NormalizedTx[], transfers: NormalizedTokenTransfer[]): Counterparty[] {
  const m = new Map<string, Counterparty>();
  const bump = (a: Address | null | undefined, dir: "sent" | "received") => {
    if (!a || a.toLowerCase() === self.toLowerCase()) return;
    const k = a.toLowerCase();
    const c = m.get(k) ?? { address: a, interactions: 0, sent: 0, received: 0 };
    c.interactions++;
    c[dir]++;
    m.set(k, c);
  };
  for (const t of txs) t.from.toLowerCase() === self.toLowerCase() ? bump(t.to, "sent") : bump(t.from, "received");
  for (const t of transfers) t.from.toLowerCase() === self.toLowerCase() ? bump(t.to, "sent") : bump(t.from, "received");
  return [...m.values()].sort((a, b) => b.interactions - a.interactions);
}
