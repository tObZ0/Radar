"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { usePublicClient } from "wagmi";
import type { UnlockedSession } from "@/lib/vault/session";
import { scanForPayments, type OwnedPayment, type ScanProgress, type ScanState } from "@/lib/scan/scanner";
import { loadHoldings } from "@/lib/scan/balances";
import { useProtocolStatus } from "./use-protocol-status";
import { useActiveNetwork } from "./use-network";

type ScanStore = Record<string, ScanState>;

/** Persisted scan state, incremental scanning and live holdings for the unlocked identity. */
export function useScanner(session: UnlockedSession | null, { auto = true }: { auto?: boolean } = {}) {
  const network = useActiveNetwork();
  const client = usePublicClient({ chainId: network.chain.id });
  const { data: protocol } = useProtocolStatus(network);
  const qc = useQueryClient();
  const key = ["scan", session?.fingerprint, network.chain.id];
  const [progress, setProgress] = useState<ScanProgress>();
  const abort = useRef<AbortController | null>(null);

  const state = useQuery({
    queryKey: key,
    enabled: !!session,
    queryFn: async () => (await session!.store.get<ScanStore>("scan", {}))[String(network.chain.id)] ?? null,
  });

  const scan = useMutation({
    mutationFn: async () => {
      if (!session || !client || !network.announcer) throw new Error("Scanning is not available");
      abort.current?.abort();
      abort.current = new AbortController();
      const next = await scanForPayments({
        client,
        announcer: network.announcer.address,
        startBlock: network.announcer.startBlock,
        keys: session.viewing,
        chainId: network.chain.id,
        state: state.data ?? undefined,
        signal: abort.current.signal,
        onProgress: setProgress,
      });
      // Keep receipt-imported payments that the chain scan has not superseded.
      await session.store.update<ScanStore>("scan", {}, (all) => ({ ...all, [String(network.chain.id)]: next }));
      return next;
    },
    onSuccess: (next) => {
      qc.setQueryData(key, next);
      qc.invalidateQueries({ queryKey: ["holdings", session?.fingerprint, network.chain.id] });
    },
    onSettled: () => setProgress(undefined),
  });

  const canScan = !!session && !!protocol?.canAnnounce && !!client;
  // Scans are incremental (cursor minus a small reorg window), so keeping them fresh is cheap:
  // rescan on mount when older than 15s, then every 30s while a scanning page is open.
  const stale = !state.data || Date.now() - state.data.updatedAt > 15_000;
  const pending = useRef(false);
  pending.current = scan.isPending;
  useEffect(() => {
    if (auto && canScan && state.isFetched && stale && !scan.isPending && !scan.isError) scan.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, canScan, state.isFetched, stale]);
  useEffect(() => {
    if (!auto || !canScan) return;
    const t = setInterval(() => {
      if (!pending.current && document.visibilityState === "visible") scan.mutate();
    }, 30_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, canScan]);
  useEffect(() => () => abort.current?.abort(), []);

  const payments: OwnedPayment[] = state.data?.payments ?? [];
  const holdings = useQuery({
    queryKey: ["holdings", session?.fingerprint, network.chain.id, payments.map((p) => p.id).join(",")],
    enabled: !!client && payments.length > 0,
    refetchInterval: 20_000,
    queryFn: async () => {
      // Below the cost of a 21k-gas transfer, native balance is unrecoverable dust.
      const gasPrice = await client!.getGasPrice();
      return loadHoldings(client!, payments, { dustThreshold: 21_000n * gasPrice * 2n });
    },
  });

  async function addPayment(p: OwnedPayment) {
    if (!session) return;
    const next = await session.store.update<ScanStore>("scan", {}, (all) => {
      const cur: ScanState = all[String(network.chain.id)] ?? { chainId: network.chain.id, announcer: network.announcer!.address, cursor: (network.announcer?.startBlock ?? 1n) - 1n, payments: [], updatedAt: 0 };
      if (cur.payments.some((x) => x.stealthAddress.toLowerCase() === p.stealthAddress.toLowerCase())) return all;
      return { ...all, [String(network.chain.id)]: { ...cur, payments: [p, ...cur.payments] } };
    });
    qc.setQueryData(key, next[String(network.chain.id)]);
  }

  return { network, state: state.data, payments, holdings, scan, progress, canScan, protocol, addPayment, client };
}
