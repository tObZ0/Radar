import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fromBase58, toHex, utf8 } from './bytes';
import type { LaunchRecord } from './record';
import { algorithms } from './signing';

/**
 * The text the creator wallet signs (Ed25519, `signMessage`) to vouch for the
 * post-quantum key and the coin. Without it anyone could make a key and name
 * someone else's wallet and coin. See SPEC.md, section 3.
 */
export function walletStatement(r: LaunchRecord): string {
  return [
    'Sealpad wallet statement v3',
    '',
    'I control this post-quantum signing key and used it to seal the coin below.',
    'Signing this message does not move funds.',
    '',
    `Coin: ${r.mint}`,
    `Wallet: ${r.creator}`,
    `${algorithms(r.publicKey)} public key SHA-256: ${toHex(sha256(r.publicKey))}`,
  ].join('\n');
}

export function verifyWalletStatement(signature: Uint8Array, r: LaunchRecord): boolean {
  try {
    return ed25519.verify(signature, utf8(walletStatement(r)), fromBase58(r.creator), { zip215: false });
  } catch {
    return false;
  }
}
