"use client";
import { useQuery } from "@tanstack/react-query";
import { decodeNote, noteNullifier, DEPOSIT_EVENT } from "@nocturne/sdk";
import { parseAbiItem, type Address } from "viem";
import { publicClient } from "./client";
import { config } from "./config";
import type { StoredNote } from "./vault";

export interface NoteStatus {
  deposited: boolean;
  spent: boolean;
  leafIndex: bigint | null;
  laterDeposits: bigint; // deposits after yours: they grow your anonymity set
  poolSize: bigint;
  depositedAt: number | null;
}

const SPENT_EVENT = parseAbiItem("event Spent(uint256 indexed nullifier, uint256 root, bytes32 indexed actionHash)");

/**
 * Downloads every Deposit and Spent event of a pool and matches notes locally. Never querying the RPC
 * for "my" commitment or nullifier keeps the RPC provider from learning which note this browser holds.
 */
export function usePoolEvents(pool: Address | null) {
  return useQuery({
    queryKey: ["pool-events", pool],
    enabled: !!pool && !!config.deployment,
    refetchInterval: 20_000,
    queryFn: async () => {
      const latest = await publicClient.getBlockNumber();
      const deposits = new Map<string, { index: bigint; timestamp: number }>();
      const spent = new Set<string>();
      const step = 50_000n;
      for (let start = BigInt(config.deployment!.startBlock); start <= latest; start += step) {
        const end = start + step - 1n > latest ? latest : start + step - 1n;
        const [d, sp] = await Promise.all([
          publicClient.getLogs({ address: pool!, event: DEPOSIT_EVENT, fromBlock: start, toBlock: end }),
          publicClient.getLogs({ address: pool!, event: SPENT_EVENT, fromBlock: start, toBlock: end }),
        ]);
        for (const l of d) deposits.set(l.args.commitment!.toString(), { index: l.args.leafIndex!, timestamp: Number(l.args.timestamp!) });
        for (const l of sp) spent.add(l.args.nullifier!.toString());
      }
      return { deposits, spent, size: BigInt(deposits.size) };
    },
  });
}

export function useNoteStatus(n: StoredNote | null) {
  const ev = usePoolEvents((n?.pool as Address) ?? null);
  const data: NoteStatus | undefined = (() => {
    if (!n || !ev.data) return undefined;
    const note = decodeNote(n.text);
    const dep = ev.data.deposits.get(note.commitment);
    return {
      deposited: !!dep,
      spent: ev.data.spent.has(noteNullifier(note).toString()),
      leafIndex: dep?.index ?? null,
      laterDeposits: dep ? ev.data.size - dep.index - 1n : 0n,
      poolSize: ev.data.size,
      depositedAt: dep?.timestamp ?? null,
    };
  })();
  return { data, isLoading: ev.isLoading, isError: ev.isError };
}

export type Readiness = { ready: boolean; reasons: string[] };

export function readiness(st: NoteStatus | undefined, minAgeHours: number): Readiness {
  if (!st) return { ready: false, reasons: ["Loading"] };
  const reasons: string[] = [];
  if (!st.deposited) reasons.push("Not deposited yet");
  if (st.spent) reasons.push("Already spent");
  if (st.deposited && st.poolSize < 5n) reasons.push(`Pool has only ${st.poolSize} deposits (weak anonymity set)`);
  if (st.deposited && st.laterDeposits < 3n) reasons.push(`Only ${st.laterDeposits} deposits after yours`);
  if (st.depositedAt && Date.now() / 1000 - st.depositedAt < minAgeHours * 3600) reasons.push(`Deposited less than ${minAgeHours}h ago`);
  const hard = !st.deposited || st.spent;
  return { ready: !hard && reasons.length === 0, reasons };
}
