"use client";

/** Non-secret, per-device preferences and public identity records (localStorage). */

export interface Settings {
  autoLockMinutes: number;
  gasStipendHype: string;
}
export const DEFAULT_SETTINGS: Settings = { autoLockMinutes: 15, gasStipendHype: "0.002" };

export interface IdentityRecord {
  /** st:elysium:0x… — public by design, safe to persist. */
  uri: string;
  fingerprint: string;
  /** The wallet produced identical signatures twice; safe to skip the double-sign next time. */
  deterministic: boolean;
  createdAt: number;
}

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode): preferences simply don't persist */
  }
};

export const loadSettings = () => read<Settings>("shade:settings", DEFAULT_SETTINGS);
export const saveSettings = (s: Settings) => write("shade:settings", s);

export const loadIdentityRecords = () => read<Record<string, IdentityRecord>>("shade:identities", {});
export function saveIdentityRecord(owner: string, rec: IdentityRecord) {
  write("shade:identities", { ...loadIdentityRecords(), [owner.toLowerCase()]: rec });
}
export function forgetIdentityRecord(owner: string) {
  const all = loadIdentityRecords();
  delete all[owner.toLowerCase()];
  write("shade:identities", all);
}
