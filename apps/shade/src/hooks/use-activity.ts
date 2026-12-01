"use client";

import { useQuery } from "@tanstack/react-query";
import type { Address, Hex } from "viem";
import type { UnlockedSession } from "@/lib/vault/session";
import type { HistoryEntry } from "@/lib/history";
import type { OwnedPayment } from "@/lib/scan/scanner";

export type ActivityItem =
  | { kind: "received"; id: string; at: number; payment: OwnedPayment; chainId: number }
  | { kind: "sent" | "swept"; id: string; at: number; entry: HistoryEntry; chainId: number };

export function useHistoryEntries(session: UnlockedSession | null) {
  return useQuery({
    queryKey: ["history", session?.fingerprint],
    enabled: !!session,
    staleTime: 0,
    queryFn: () => session!.store.get<HistoryEntry[]>("history", []),
  });
}

/** Unified, newest-first ledger: received (from scans) + sent and swept (encrypted history). */
export function buildActivity(history: HistoryEntry[], payments: OwnedPayment[], chainId: number): ActivityItem[] {
  const items: ActivityItem[] = [
    ...history.filter((h) => h.kind !== "received").map((entry) => ({ kind: entry.kind as "sent" | "swept", id: entry.id, at: entry.createdAt, entry, chainId: entry.chainId })),
    ...payments.map((payment) => ({ kind: "received" as const, id: payment.id, at: payment.timestamp ?? 0, payment, chainId })),
  ];
  return items.sort((a, b) => b.at - a.at);
}

export interface CsvRow {
  date: string;
  type: string;
  asset: string;
  amount: string;
  counterparty: string;
  stealthAddress: Address | "";
  txHash: Hex | "";
}

const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export function toCsv(rows: CsvRow[]): string {
  const header: (keyof CsvRow)[] = ["date", "type", "asset", "amount", "counterparty", "stealthAddress", "txHash"];
  return [header.join(","), ...rows.map((r) => header.map((h) => esc(String(r[h]))).join(","))].join("\n");
}
