"use client";
/**
 * Envelopes you've sent, saved only in this browser (localStorage) so you can re-share
 * them or take the money back. Each entry holds the envelope's key, so treat this
 * device like a wallet: anyone using it can open these envelopes.
 */
import type { Network } from "./envelope";

export type SentEnvelope = {
  /** "packet": a group envelope; `seed` is then its master seed and `address` its first share. */
  kind?: "single" | "packet";
  shares?: number;
  split?: "random" | "equal";
  seed: string; // base58
  address: string;
  /** Chain (Solana when absent) and asset as shown, e.g. USDC, SOL, ETH, BTC. */
  chain?: Network;
  asset: string;
  /** Base / Bitcoin: where "take back" returns the money (the wallet or address that funded it). */
  returnTo?: string;
  amount: string; // as typed, for display; the chain is the source of truth
  to?: string;
  from?: string;
  note?: string;
  createdAt: number;
  /** Timed envelopes: the exact link that was shared (it can't be rebuilt from the key) and when it opens. */
  link?: string;
  opensAt?: number;
  fundSignature?: string;
};

const KEY = "sealpay.sent.v1";

export function listSent(): SentEnvelope[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
export function saveSent(e: SentEnvelope) {
  const all = listSent().filter((x) => x.address !== e.address);
  localStorage.setItem(KEY, JSON.stringify([e, ...all]));
}
export function removeSent(address: string) {
  localStorage.setItem(KEY, JSON.stringify(listSent().filter((x) => x.address !== address)));
}
