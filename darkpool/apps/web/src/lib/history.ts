/**
 * Client-encrypted order history. Stored in localStorage and optionally backed up to the API,
 * always as AES-256-GCM ciphertext under the wallet-derived history key.
 */
import { aesDecrypt, aesEncrypt, fromB64, toB64, type WalletKeys } from "@darkpool/crypto";
import type { OrderStatus, WireOrder } from "@darkpool/sdk";
import { api } from "./api";

export interface HistoryItem {
  handle: string;
  orderHash: `0x${string}`;
  chainId: number;
  side: "buy" | "sell";
  kind: "batch" | "otc";
  order: WireOrder;
  signature: `0x${string}`;
  createdAt: number;
  label?: string; // e.g. "slice 2/4"
  lastStatus?: OrderStatus;
  seq?: number;
  cancelTx?: `0x${string}`;
}

const lsKey = (k: WalletKeys) => `dp:hist:${k.historyId}`;
const aad = (k: WalletKeys) => new TextEncoder().encode(k.historyId);

export async function loadHistory(k: WalletKeys): Promise<HistoryItem[]> {
  let blob: string | null = null;
  try { blob = localStorage.getItem(lsKey(k)); } catch { /* storage unavailable */ }
  if (!blob) {
    try {
      const r = await api.get<{ blob: string | null }>(`/v1/history/${k.historyId}`);
      blob = r.blob;
    } catch { /* offline backup unavailable */ }
  }
  if (!blob) return [];
  try {
    const pt = await aesDecrypt(k.historyKey, fromB64(blob), aad(k));
    return JSON.parse(new TextDecoder().decode(pt)) as HistoryItem[];
  } catch {
    return [];
  }
}

export async function saveHistory(k: WalletKeys, items: HistoryItem[], backup = true) {
  const ct = toB64(await aesEncrypt(k.historyKey, new TextEncoder().encode(JSON.stringify(items)), aad(k)));
  try { localStorage.setItem(lsKey(k), ct); } catch { /* ignore */ }
  if (backup) await api.put(`/v1/history/${k.historyId}`, { blob: ct }).catch(() => undefined);
}
