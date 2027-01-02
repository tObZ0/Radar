import { decodeBundle, encodeBundle, type Bundle, type Network } from '@sealpad/core';

/**
 * A sealed launch that is not finished. Kept in this browser so that a reload
 * does not throw away the address search. Holds the secret of the *mint address*
 * (worthless once the coin exists), never the post-quantum private keys.
 */
export interface Draft {
  bundle: Bundle;
  network: Network;
  /** Hex scalar of the address search. */
  searchSecret: string;
  /** Hex scalar of the found address. */
  mintSecret?: string;
  description: string;
  image: string;
  /** Set once the coin exists, whoever launched it. */
  launchedMint?: string;
}

const KEY = 'sealpad-launch-v2';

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
