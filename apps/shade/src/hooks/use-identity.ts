"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useConnection, useSignMessage } from "wagmi";
import { KEY_DERIVATION_MESSAGE, deriveKeysFromSignature, formatMetaAddressURI, metaAddressFingerprint, metaAddressOf, signaturesMatch } from "@shade/stealth";
import { lock, sessionStore, unlockWithKeys, type Session } from "@/lib/vault/session";
import { loadIdentityRecords, saveIdentityRecord, type IdentityRecord } from "@/lib/vault/settings";

const SERVER_SNAPSHOT: Session = { status: "locked" };
const serverSnapshot = () => SERVER_SNAPSHOT;

export function useSession(): Session {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.get, serverSnapshot);
}

export type UnlockStep = "idle" | "signing" | "confirming" | "deriving";

export class DeterminismError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeterminismError";
  }
}

/** Wallet + session + unlock flow in one place. */
export function useIdentity() {
  const session = useSession();
  const { address, status: walletStatus } = useConnection();
  const { signMessageAsync } = useSignMessage();
  const [step, setStep] = useState<UnlockStep>("idle");
  const [error, setError] = useState<Error | null>(null);
  const [record, setRecord] = useState<IdentityRecord | undefined>();

  useEffect(() => {
    setRecord(address ? loadIdentityRecords()[address.toLowerCase()] : undefined);
  }, [address, session.status]);

  // Keys derived from wallet A must not stay unlocked when the user switches to wallet B.
  useEffect(() => {
    if (session.status === "unlocked" && session.mode === "full" && address && session.owner?.toLowerCase() !== address.toLowerCase()) {
      lock("account-changed");
    }
  }, [address, session]);

  const unlock = useCallback(async () => {
    if (!address) throw new Error("Connect a wallet first");
    setError(null);
    try {
      setStep("signing");
      const first = await signMessageAsync({ message: KEY_DERIVATION_MESSAGE });
      const known = loadIdentityRecords()[address.toLowerCase()];
      if (!known?.deterministic) {
        setStep("confirming");
        const second = await signMessageAsync({ message: KEY_DERIVATION_MESSAGE });
        if (!signaturesMatch(first, second)) {
          throw new DeterminismError(
            "Your wallet produced two different signatures for the same message. Keys derived from it could not be recreated later, so SHADE will not use it. Try MetaMask, Rabby or a hardware wallet.",
          );
        }
      }
      setStep("deriving");
      const keys = deriveKeysFromSignature(first);
      const meta = metaAddressOf(keys);
      const uri = formatMetaAddressURI(meta);
      if (known && known.uri !== uri) {
        throw new DeterminismError("This wallet derived a different identity than last time on this device. Your wallet's signatures are not stable; SHADE refused to continue.");
      }
      const rec: IdentityRecord = { uri, fingerprint: metaAddressFingerprint(meta), deterministic: true, createdAt: known?.createdAt ?? Date.now() };
      saveIdentityRecord(address, rec);
      setRecord(rec);
      await unlockWithKeys(keys, address);
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      setError(/rejected|denied/i.test(err.message) ? new Error("Signature request was rejected.") : err);
      throw err;
    } finally {
      setStep("idle");
    }
  }, [address, signMessageAsync]);

  return { session, address, walletStatus, record, unlock, lock: () => lock("manual"), step, error };
}
