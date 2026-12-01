"use client";

import type { Address, Hex } from "viem";
import {
  encodeMetaAddress,
  formatMetaAddressURI,
  metaAddressFingerprint,
  publicKeyOf,
  type MetaAddress,
  type StealthKeys,
  type ViewingKeys,
} from "@shade/stealth";
import { EncryptedStore, indexedDbBackend } from "./store";
import { loadSettings } from "./settings";

export interface UnlockedSession {
  status: "unlocked";
  mode: "full" | "watch";
  /** Wallet that derived the keys (full mode only). */
  owner?: Address;
  viewing: ViewingKeys;
  /** Present only in full mode. Never persisted, never sent anywhere. */
  spendingPrivateKey?: Hex;
  meta: MetaAddress;
  metaHex: Hex;
  uri: string;
  fingerprint: string;
  store: EncryptedStore;
  unlockedAt: number;
}

export type Session = { status: "locked"; reason?: "idle" | "manual" | "account-changed" } | UnlockedSession;

let session: Session = { status: "locked" };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const sessionStore = {
  get: () => session,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

let lastActivity = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
const touch = () => (lastActivity = Date.now());

function startIdleWatch() {
  if (typeof window === "undefined" || timer) return;
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(ev, touch, { passive: true });
  timer = setInterval(() => {
    const mins = loadSettings().autoLockMinutes;
    if (session.status === "unlocked" && mins > 0 && Date.now() - lastActivity > mins * 60_000) lock("idle");
  }, 15_000);
}

async function open(mode: "full" | "watch", viewing: ViewingKeys, spendingPrivateKey: Hex | undefined, owner?: Address): Promise<UnlockedSession> {
  const meta: MetaAddress = { spendingPublicKey: viewing.spendingPublicKey, viewingPublicKey: publicKeyOf(viewing.viewingPrivateKey) };
  const metaHex = encodeMetaAddress(meta);
  const store = await EncryptedStore.open(await indexedDbBackend(), viewing.viewingPrivateKey, metaHex);
  const s: UnlockedSession = {
    status: "unlocked",
    mode,
    owner,
    viewing,
    spendingPrivateKey,
    meta,
    metaHex,
    uri: formatMetaAddressURI(meta),
    fingerprint: metaAddressFingerprint(meta),
    store,
    unlockedAt: Date.now(),
  };
  session = s;
  touch();
  startIdleWatch();
  emit();
  return s;
}

export function unlockWithKeys(keys: StealthKeys, owner: Address) {
  return open("full", { viewingPrivateKey: keys.viewingPrivateKey, spendingPublicKey: keys.spendingPublicKey }, keys.spendingPrivateKey, owner);
}

export function unlockWatchOnly(viewing: ViewingKeys) {
  return open("watch", viewing, undefined);
}

/** Drop every reference to key material. (JS cannot zero strings; dropping refs is the best available.) */
export function lock(reason: "idle" | "manual" | "account-changed" = "manual") {
  if (session.status === "locked") return;
  session = { status: "locked", reason };
  emit();
}

if (typeof window !== "undefined") {
  // Never leave keys in a page restored from the back/forward cache.
  window.addEventListener("pagehide", () => lock("manual"));
}
