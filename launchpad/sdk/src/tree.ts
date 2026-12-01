import { parseAbiItem, type Address, type PublicClient } from "viem";

export const DEPOSIT_EVENT = parseAbiItem(
  "event Deposit(uint256 indexed commitment, uint256 leafIndex, uint256 root, uint256 timestamp)",
);

/**
 * Reads every commitment in a pool in insertion order. Fetching the whole set (instead of asking a
 * server for "my" Merkle path) means nobody learns which leaf the developer is about to spend.
 */
export async function fetchPoolLeaves(
  client: PublicClient,
  pool: Address,
  fromBlock: bigint,
  step = 50_000n,
): Promise<bigint[]> {
  const latest = await client.getBlockNumber();
  const out: { i: bigint; c: bigint }[] = [];
  for (let start = fromBlock; start <= latest; start += step) {
    const end = start + step - 1n > latest ? latest : start + step - 1n;
    const logs = await client.getLogs({ address: pool, event: DEPOSIT_EVENT, fromBlock: start, toBlock: end });
    for (const l of logs) out.push({ i: l.args.leafIndex!, c: l.args.commitment! });
  }
  out.sort((a, b) => (a.i < b.i ? -1 : 1));
  out.forEach((x, idx) => {
    if (x.i !== BigInt(idx)) throw new Error(`missing deposit leaf ${idx}; RPC returned incomplete logs`);
  });
  return out.map((x) => x.c);
}
