import { decodeBundle, encodeBundle, type Bundle, type Network } from '@sealpad/core';

/**
 * A sealed launch that is not finished. Kept in this browser so that a reload
 * does not lose it. Holds the secret of the *mint address* (worthless once the
 * coin exists), never the post-quantum private keys.
 */
export interface Draft {
  bundle: Bundle;
  network: Network;
  /** Hex seed of the mint address. Absent for a coin that was launched elsewhere. */
  mintSecret?: string;
  description: string;
  image: string;
  /** The coin exists and only its record is missing. */
  launched: boolean;
}

const KEY = 'sealpad-launch-v3';

export function saveDraft(d: Draft | undefined): void {
  try {
    if (d) localStorage.setItem(KEY, JSON.stringify({ ...d, bundle: encodeBundle(d.bundle) }));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked or full: the launch still works, it just cannot resume.
  }
}

export function loadDraft(): Draft | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return undefined;
    const d = JSON.parse(raw);
    return { ...d, bundle: decodeBundle(d.bundle) };
  } catch {
    return undefined;
  }
}
