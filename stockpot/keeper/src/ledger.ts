import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Address, Hex } from "viem";

/**
 * The payout desk's private ledger: every allocation and the shielded payment that settled it.
 * It is the only place per-holder amounts live. Keep it on the desk's own disk and back it up.
 */
export interface LedgerEntry {
  pot: Address;
  round: string; // bigint as string
  holder: Address;
  weight: string;
  totalWeight: string;
  ethWei: string;
  salt: Hex;
  /** "sending" is written before a payment goes out; such entries are never retried automatically. */
  status: "owed" | "sending" | "paid";
  zat?: string;
  txid?: string;
  paidAt?: string;
  receiptSalt?: Hex;
}

export class Ledger {
  entries: LedgerEntry[] = [];

  constructor(private readonly path?: string) {
    if (path && existsSync(path)) this.entries = (JSON.parse(readFileSync(path, "utf8")) as { entries: LedgerEntry[] }).entries;
  }

  add(entries: LedgerEntry[]) {
    this.entries.push(...entries);
    this.save();
  }

  owed(): LedgerEntry[] {
    return this.entries.filter((e) => e.status === "owed");
  }

  save() {
    if (!this.path) return;
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify({ entries: this.entries }, null, 2));
    renameSync(tmp, this.path); // atomic replace, so a crash never leaves a half-written ledger
  }
}
