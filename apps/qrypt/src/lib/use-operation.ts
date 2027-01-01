"use client";
import { useCallback, useRef, useState } from "react";
import type { AlgorithmId } from "./pqc/algorithms";
import { errorMessage } from "./pqc/errors";
import { useSession, type HistoryEntry } from "./session";

/**
 * Runs one user-triggered operation: tracks busy and error state, records the outcome in the
 * session history, and drops results that arrive after the inputs have changed.
 */
export function useOperation<T>() {
  const { log } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<T | null>(null);
  const run = useRef(0);

  const reset = useCallback(() => {
    run.current++;
    setBusy(false);
    setError(null);
    setResult(null);
  }, []);

  const start = useCallback(
    async (operation: HistoryEntry["operation"], algorithm: AlgorithmId | null, fn: () => Promise<{ value: T; ok?: boolean; note: string }>) => {
      const mine = ++run.current;
      setBusy(true);
      setError(null);
      setResult(null);
      try {
        const { value, ok = true, note } = await fn();
        log({ operation, algorithm, ok, note });
        if (mine === run.current) setResult(value);
      } catch (e) {
        log({ operation, algorithm, ok: false, note: errorMessage(e) });
        if (mine === run.current) setError(errorMessage(e));
      } finally {
        if (mine === run.current) setBusy(false);
      }
    },
    [log],
  );
  return { busy, error, result, start, reset };
}
