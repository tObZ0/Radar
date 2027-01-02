import { sha256 } from '@noble/hashes/sha2.js';
import { toBase58 } from './bytes';

export const FINGERPRINT_LENGTH = 6;

/** First 6 characters of base58(SHA-256(signature)), over both signatures together. See SPEC.md, section 3. */
export function fingerprint(signature: Uint8Array): string {
  return toBase58(sha256(signature)).slice(0, FINGERPRINT_LENGTH);
}
