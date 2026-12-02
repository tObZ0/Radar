"use client";
import { useCallback, useState } from "react";
import { useConfig } from "wagmi";
import { waitForTransactionReceipt } from "wagmi/actions";
import { BaseError } from "viem";
import { useToast } from "@/components/toast";
import { explorerTx } from "./chains";

export function errMsg(e: unknown) {
  if (e instanceof BaseError) return e.shortMessage || e.message;
  return e instanceof Error ? e.message : String(e);
}

/** Wraps a write call with pending / success / error notifications and receipt waiting. */
export function useTx() {
  const config = useConfig();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (label: string, send: () => Promise<`0x${string}`>) => {
    setBusy(true);
    const id = toast.push({ kind: "pending", title: label, body: "Confirm in your wallet…" });
    try {
      const hash = await send();
      toast.update(id, { body: "Submitted. Waiting for confirmation…", href: explorerTx(hash) });
      const rc = await waitForTransactionReceipt(config, { hash });
      if (rc.status !== "success") throw new Error("Transaction reverted");
      toast.update(id, { kind: "success", body: "Confirmed on-chain." });
      return rc;
    } catch (e) {
      toast.update(id, { kind: "error", body: errMsg(e) });
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [config, toast]);
  return { run, busy };
}
