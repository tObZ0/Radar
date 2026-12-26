import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import type { Hex, TransactionReceipt } from "viem";
import { errorMessage } from "../lib/errors";
import { useClient } from "./data";

export type TxState =
  | { status: "idle" }
  | { status: "working"; label: string }
  | { status: "pending"; label: string; hash: Hex }
  | { status: "success"; label: string; hash: Hex; receipt: TransactionReceipt }
  | { status: "error"; message: string; hash?: Hex };

type Steps = {
  say: (label: string) => void;
  /** Wait for a transaction and fail if it reverted. */
  confirm: (label: string, hash: Hex) => Promise<TransactionReceipt>;
};

/** Runs one user action that may take several wallet steps, and reports what is happening. */
export function useTx() {
  const client = useClient();
  const queries = useQueryClient();
  const [state, setState] = useState<TxState>({ status: "idle" });

  const run = useCallback(
    async (doneLabel: string, action: (steps: Steps) => Promise<{ hash: Hex; receipt: TransactionReceipt }>) => {
      let hash: Hex | undefined;
      setState({ status: "working", label: "Preparing…" });
      try {
        const done = await action({
          say: (label) => setState({ status: "working", label }),
          confirm: async (label, h) => {
            hash = h;
            setState({ status: "pending", label, hash: h });
            const receipt = await client.waitForTransactionReceipt({ hash: h });
            if (receipt.status !== "success") throw new Error("The transaction was mined but it reverted.");
            hash = undefined;
            return receipt;
          },
        });
        setState({ status: "success", label: doneLabel, ...done });
        await queries.invalidateQueries();
        return done.receipt;
      } catch (error) {
        console.error(error);
        setState({ status: "error", message: errorMessage(error), hash });
      }
    },
    [client, queries],
  );

  const reset = useCallback(() => setState({ status: "idle" }), []);
  return { state, run, reset, busy: state.status === "working" || state.status === "pending" };
}
