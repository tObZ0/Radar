import { numberToHex, type Address, type Hex, type PublicClient } from "viem";
import {
  ANNOUNCEMENT_TOPIC,
  SCHEME_ID_SECP256K1,
  decodeMetadata,
  findOwnAnnouncements,
  matchAnnouncement,
  parseAnnouncementLog,
  type Announcement,
  type DecodedMetadata,
  type PaymentReceipt,
  type ViewingKeys,
} from "@shade/stealth";

/** A payment that belongs to the scanning identity. */
export interface OwnedPayment {
  id: string; // txHash:logIndex, or receipt:<stealthAddress>
  stealthAddress: Address;
  ephemeralPublicKey: Hex;
  sharedSecretHash: Hex;
  decoded: DecodedMetadata;
  txHash?: Hex;
  blockNumber?: bigint;
  timestamp?: number;
  sender?: Address;
  source: "announcement" | "receipt";
}

export interface ScanState {
  chainId: number;
  announcer: Address;
  /** Highest block fully scanned. */
  cursor: bigint;
  payments: OwnedPayment[];
  updatedAt: number;
}

export interface ScanProgress {
  from: bigint;
  to: bigint;
  scannedTo: bigint;
  found: number;
}

/** Blocks re-scanned on every run so a shallow reorg cannot hide a payment. */
export const REORG_OVERLAP = 64n;
const MIN_CHUNK = 500n;

// Structural on purpose: any EIP-1193 style client (viem PublicClient, a raw provider) works.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LogsClient = { request: (args: { method: "eth_getLogs"; params: [any] }) => Promise<unknown> };

/**
 * Fetch scheme-1 Announcement logs in [from, to], splitting the range adaptively: start large
 * (Elysium's public RPC serves millions of blocks per request) and halve on provider errors.
 */
export async function fetchAnnouncements(
  client: LogsClient,
  args: { announcer: Address; from: bigint; to: bigint; initialChunk?: bigint; signal?: AbortSignal; onChunk?: (scannedTo: bigint, found: number) => void },
): Promise<Announcement[]> {
  const out: Announcement[] = [];
  let chunk = args.initialChunk ?? 2_000_000n;
  let start = args.from;
  while (start <= args.to) {
    if (args.signal?.aborted) throw new DOMException("Scan cancelled", "AbortError");
    const end = start + chunk - 1n > args.to ? args.to : start + chunk - 1n;
    let logs: unknown[];
    try {
      logs = (await client.request({
        method: "eth_getLogs",
        params: [{ address: args.announcer, fromBlock: numberToHex(start), toBlock: numberToHex(end), topics: [ANNOUNCEMENT_TOPIC, numberToHex(SCHEME_ID_SECP256K1, { size: 32 })] }],
      })) as unknown[];
    } catch (e) {
      if (chunk <= MIN_CHUNK) throw e;
      chunk /= 2n;
      continue;
    }
    for (const raw of logs as { topics: Hex[]; data: Hex; blockNumber: Hex; transactionHash: Hex; logIndex: Hex }[]) {
      const a = parseAnnouncementLog({ topics: raw.topics as [Hex, ...Hex[]], data: raw.data, blockNumber: BigInt(raw.blockNumber), transactionHash: raw.transactionHash, logIndex: Number(raw.logIndex) });
      if (a) out.push(a);
    }
    args.onChunk?.(end, out.length);
    start = end + 1n;
  }
  return out;
}

/**
 * Incremental scan. Resumes from the saved cursor (minus a reorg overlap), filters with the
 * view tag fast path, de-duplicates, and returns the new state. Only the viewing key is used.
 */
export async function scanForPayments(args: {
  client: Pick<PublicClient, "request" | "getBlockNumber" | "getBlock">;
  announcer: Address;
  startBlock: bigint;
  keys: ViewingKeys;
  chainId: number;
  state?: ScanState;
  signal?: AbortSignal;
  onProgress?: (p: ScanProgress) => void;
  initialChunk?: bigint;
}): Promise<ScanState> {
  const { client, announcer, keys, chainId } = args;
  const prev = args.state && args.state.announcer.toLowerCase() === announcer.toLowerCase() && args.state.chainId === chainId ? args.state : undefined;
  const head = await client.getBlockNumber();
  const resumeFrom = prev ? (prev.cursor - REORG_OVERLAP > args.startBlock ? prev.cursor - REORG_OVERLAP : args.startBlock) : args.startBlock;
  const from = resumeFrom;
  const payments = new Map((prev?.payments ?? []).map((p) => [p.id, p]));

  if (from <= head) {
    const announcements = await fetchAnnouncements(client, {
      announcer,
      from,
      to: head,
      signal: args.signal,
      initialChunk: args.initialChunk,
      onChunk: (scannedTo) => args.onProgress?.({ from, to: head, scannedTo, found: payments.size }),
    });
    const mine = findOwnAnnouncements(announcements, keys);
    const blockTimes = new Map<bigint, number>();
    for (const m of mine) {
      const id = `${m.transactionHash}:${m.logIndex}`;
      if (payments.has(id)) continue;
      if (!blockTimes.has(m.blockNumber)) {
        const block = await client.getBlock({ blockNumber: m.blockNumber }).catch(() => undefined);
        if (block) blockTimes.set(m.blockNumber, Number(block.timestamp) * 1000);
      }
      // A receipt-imported payment later seen on-chain is upgraded to the announced record.
      payments.delete(`receipt:${m.stealthAddress.toLowerCase()}`);
      payments.set(id, {
        id,
        stealthAddress: m.stealthAddress,
        ephemeralPublicKey: m.ephemeralPublicKey,
        sharedSecretHash: m.sharedSecretHash,
        decoded: m.decoded,
        txHash: m.transactionHash,
        blockNumber: m.blockNumber,
        timestamp: blockTimes.get(m.blockNumber),
        sender: m.caller,
        source: "announcement",
      });
    }
  }
  args.onProgress?.({ from, to: head, scannedTo: head, found: payments.size });
  return { chainId, announcer, cursor: head, payments: [...payments.values()].sort((a, b) => Number((b.blockNumber ?? 0n) - (a.blockNumber ?? 0n))), updatedAt: Date.now() };
}

/** Verify a receipt against the viewing key and turn it into a payment record. */
export async function paymentFromReceipt(
  client: Pick<PublicClient, "getTransaction" | "getBlock">,
  receipt: PaymentReceipt,
  keys: ViewingKeys,
): Promise<OwnedPayment> {
  const h = matchAnnouncement({ stealthAddress: receipt.stealthAddress, ephemeralPublicKey: receipt.ephemeralPublicKey }, keys);
  if (!h) throw new Error("This receipt is not addressed to your identity.");
  let sender: Address | undefined;
  let blockNumber: bigint | undefined;
  let timestamp: number | undefined;
  if (receipt.txHash) {
    const tx = await client.getTransaction({ hash: receipt.txHash }).catch(() => undefined);
    if (tx) {
      sender = tx.from;
      blockNumber = tx.blockNumber ?? undefined;
      if (blockNumber !== undefined) timestamp = Number((await client.getBlock({ blockNumber })).timestamp) * 1000;
    }
  }
  return {
    id: `receipt:${receipt.stealthAddress.toLowerCase()}`,
    stealthAddress: receipt.stealthAddress,
    ephemeralPublicKey: receipt.ephemeralPublicKey,
    sharedSecretHash: h,
    decoded: decodeMetadata("0x"),
    txHash: receipt.txHash,
    blockNumber,
    timestamp,
    sender,
    source: "receipt",
  };
}
