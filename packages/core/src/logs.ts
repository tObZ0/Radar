import type { Address, Hash, Log, PublicClient } from "viem";
import type { ChainConfig } from "@radar/chains";
import { TOPICS, decodeLog, type DecodedEvent } from "./decode";

export interface ScannedEvent {
  event: DecodedEvent;
  blockNumber: bigint;
  blockHash: Hash;
  txHash: Hash;
  logIndex: number;
}

/**
 * eth_getLogs over [from, to] split into chunks the provider accepts. On a
 * "range too large" error the chunk is halved and retried.
 */
export async function getLogsChunked(
  client: PublicClient,
  chain: ChainConfig,
  params: { address?: Address | Address[]; topics?: (Hash | Hash[] | null)[]; fromBlock: bigint; toBlock: bigint },
): Promise<Log[]> {
  const out: Log[] = [];
  let step = BigInt(chain.logBlockRange);
  let from = params.fromBlock;
  while (from <= params.toBlock) {
    const to = from + step - 1n > params.toBlock ? params.toBlock : from + step - 1n;
    try {
      const logs = await client.request({
        method: "eth_getLogs",
        params: [
          {
            address: params.address,
            topics: params.topics as never,
            fromBlock: `0x${from.toString(16)}`,
            toBlock: `0x${to.toString(16)}`,
          },
        ],
      });
      out.push(
        ...(logs as unknown as Array<Record<string, string | string[]>>).map(
          (l) =>
            ({
              ...l,
              blockNumber: BigInt(l.blockNumber as string),
              logIndex: Number(l.logIndex),
              transactionIndex: Number(l.transactionIndex),
            }) as unknown as Log,
        ),
      );
      from = to + 1n;
    } catch (e) {
      const msg = (e as Error).message.toLowerCase();
      if (step > 1n && /range|limit|too many|exceed|10000|block/.test(msg)) {
        step = step / 2n;
        continue;
      }
      throw e;
    }
  }
  return out;
}

export function decodeLogs(logs: Log[]): ScannedEvent[] {
  const out: ScannedEvent[] = [];
  for (const l of logs) {
    const event = decodeLog(l);
    if (!event || l.blockNumber == null || l.transactionHash == null || l.logIndex == null || l.blockHash == null) continue;
    out.push({ event, blockNumber: l.blockNumber, blockHash: l.blockHash, txHash: l.transactionHash, logIndex: l.logIndex });
  }
  return out;
}

/** Recent ERC-20 transfers of `token` over the last `blocks` blocks, newest first. */
export async function recentTokenTransfers(client: PublicClient, chain: ChainConfig, token: Address, blocks: number) {
  const head = await client.getBlockNumber({ cacheTime: 0 });
  const fromBlock = head - BigInt(blocks) > 0n ? head - BigInt(blocks) : 0n;
  const logs = await getLogsChunked(client, chain, { address: token, topics: [TOPICS.transfer], fromBlock, toBlock: head });
  return { fromBlock, toBlock: head, events: decodeLogs(logs).reverse() };
}
