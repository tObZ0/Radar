import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fromBase58, toHex, utf8 } from './bytes';
import { ALGORITHMS } from './signing';

/**
 * The text the creator wallet signs (Ed25519, `signMessage`) to tie itself to an
 * signing key and to one contract address. Naming the address stops anyone from
 * reusing a published record for a second coin with the same ending. See SPEC.md,
 * section 4.
 */
export function walletStatement(creator: string, publicKey: Uint8Array, mint: string): string {
  return [
    'Sealpad wallet statement v2',
    '',
    'I control this post-quantum signing key and used it to seal the coin below.',
    'Signing this message does not move funds.',
    '',
    `Coin: ${mint}`,
    `Wallet: ${creator}`,
    `${ALGORITHMS} public key SHA-256: ${toHex(sha256(publicKey))}`,
  ].join('\n');
}

export function verifyWalletStatement(
  signature: Uint8Array,
  creator: string,
  publicKey: Uint8Array,
  mint: string,
): boolean {
  try {
    return ed25519.verify(
      signature,
      utf8(walletStatement(creator, publicKey, mint)),
      fromBase58(creator),
      { zip215: false },
    );
  } catch {
    return false;
  }
}
