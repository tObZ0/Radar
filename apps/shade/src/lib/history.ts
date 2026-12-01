import type { Address, Hex } from "viem";
import type { Asset } from "@shade/stealth";
import type { EncryptedStore } from "./vault/store";

interface Base {
  id: string;
  chainId: number;
  createdAt: number;
  asset: Asset;
  symbol: string;
  decimals: number;
  amount: bigint;
}

export interface SentEntry extends Base {
  kind: "sent";
  recipientFingerprint: string;
  recipientSource: "link" | "meta-address" | "registry" | "request" | "invoice";
  stealthAddress: Address;
  ephemeralPublicKey: Hex;
  stipend: bigint;
  hashes: Hex[];
  status: "pending" | "complete" | "failed" | "unannounced";
  error?: string;
  memo?: string;
}

export interface ReceivedEntry extends Base {
  kind: "received";
  stealthAddress: Address;
  ephemeralPublicKey: Hex;
  txHash: Hex;
  blockNumber: bigint;
  from: Address;
  invoiceTag?: Hex;
}

export interface SweptEntry extends Base {
  kind: "swept";
  stealthAddress: Address;
  to: Address;
  txHash: Hex;
  fee: bigint;
}

export type HistoryEntry = SentEntry | ReceivedEntry | SweptEntry;

export const newId = () => crypto.randomUUID();

export async function recordHistory(store: EncryptedStore, entry: HistoryEntry) {
  await store.update<HistoryEntry[]>("history", [], (h) => [...h.filter((x) => x.id !== entry.id), entry]);
}

export async function patchHistory<T extends HistoryEntry>(store: EncryptedStore, id: string, patch: Partial<T>) {
  await store.update<HistoryEntry[]>("history", [], (h) => h.map((x) => (x.id === id ? ({ ...x, ...patch } as HistoryEntry) : x)));
}
