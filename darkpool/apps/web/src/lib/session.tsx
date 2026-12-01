"use client";
/**
 * Private session: wallet-derived keys held in memory only (never persisted).
 *  - view key: decrypts status updates the matcher encrypts to this wallet
 *  - history key: encrypts the local + backed-up order history
 * Derived from a deterministic signature over a fixed, non-transactional message.
 */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAccount, useChainId, useSignMessage } from "wagmi";
import { deriveWalletKeys, fromHex, keyDerivationMessage, type WalletKeys } from "@darkpool/crypto";
import { deploymentFor } from "./deployments";

interface Ctx {
  keys: WalletKeys | null;
  unlocking: boolean;
  error: string | null;
  unlock: () => Promise<WalletKeys | null>;
  lock: () => void;
}

const SessionCtx = createContext<Ctx>({ keys: null, unlocking: false, error: null, unlock: async () => null, lock: () => {} });

export function PrivateSessionProvider({ children }: { children: React.ReactNode }) {
  const { address } = useAccount();
  const chainId = useChainId();
  const { signMessageAsync } = useSignMessage();
  const [keys, setKeys] = useState<WalletKeys | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setKeys(null); // wallet or chain changed: drop keys
  }, [address, chainId]);

  const unlock = useCallback(async () => {
    const dep = deploymentFor(chainId);
    if (!address || !dep) return null;
    setUnlocking(true);
    setError(null);
    try {
      const sig = await signMessageAsync({ message: keyDerivationMessage(dep.chainId, dep.settlement, address) });
      const k = await deriveWalletKeys(fromHex(sig));
      setKeys(k);
      return k;
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0]! : "signature rejected");
      return null;
    } finally {
      setUnlocking(false);
    }
  }, [address, chainId, signMessageAsync]);

  return <SessionCtx.Provider value={{ keys, unlocking, error, unlock, lock: () => setKeys(null) }}>{children}</SessionCtx.Provider>;
}

export const usePrivateSession = () => useContext(SessionCtx);
