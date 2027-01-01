"use client";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { AlgorithmId } from "./pqc/algorithms";
import type { KeyPair } from "./pqc/engine";
import type { MessageInput, PreparedPayload } from "./pqc/payload";

/**
 * Everything the Lab remembers, held only in this tab's memory. Nothing here is written to
 * localStorage, cookies or a server; reloading or closing the tab erases it.
 */
export interface SignedMessage {
  algorithm: AlgorithmId;
  input: MessageInput;
  prepared: PreparedPayload;
  publicKey: Uint8Array;
  signature: Uint8Array;
}

/** History entries have no field that could hold a key, message or signature. */
export interface HistoryEntry {
  id: number;
  at: Date;
  operation: "Generate keys" | "Import key" | "Sign message" | "Verify signature" | "Verify on testnet (read-only)" | "Deploy contract" | "Check contract" | "Record on testnet";
  algorithm: AlgorithmId | null;
  ok: boolean;
  note: string;
}

interface Session {
  keys: Partial<Record<AlgorithmId, KeyPair>>;
  signed: SignedMessage | null;
  history: HistoryEntry[];
  setKeys(algorithm: AlgorithmId, keys: KeyPair): void;
  setSigned(signed: SignedMessage): void;
  log(entry: Omit<HistoryEntry, "id" | "at">): void;
  clearHistory(): void;
  wipe(): void;
}

const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [keys, setKeyState] = useState<Session["keys"]>({});
  const [signed, setSigned] = useState<SignedMessage | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const live = useRef<Session["keys"]>({});
  const nextId = useRef(1);

  const setKeys = useCallback((algorithm: AlgorithmId, pair: KeyPair) => {
    const old = live.current[algorithm];
    if (old && old !== pair) old.secretKey.fill(0);
    live.current = { ...live.current, [algorithm]: pair };
    setKeyState(live.current);
  }, []);
  const wipe = useCallback(() => {
    for (const pair of Object.values(live.current)) pair.secretKey.fill(0);
    live.current = {};
    setKeyState({});
    setSigned(null);
  }, []);
  const log = useCallback((entry: Omit<HistoryEntry, "id" | "at">) => {
    setHistory((h) => [{ ...entry, id: nextId.current++, at: new Date() }, ...h].slice(0, 200));
  }, []);
  const clearHistory = useCallback(() => setHistory([]), []);

  const value = useMemo(
    () => ({ keys, signed, history, setKeys, setSigned, log, clearHistory, wipe }),
    [keys, signed, history, setKeys, log, clearHistory, wipe],
  );
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const session = useContext(Context);
  if (!session) throw new Error("useSession must be used inside SessionProvider");
  return session;
}
