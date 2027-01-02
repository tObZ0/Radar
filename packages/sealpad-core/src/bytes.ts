import { base58, base64, hex } from '@scure/base';

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

export const toBase58 = (b: Uint8Array): string => base58.encode(b);
export const fromBase58 = (s: string): Uint8Array => base58.decode(s);
export const toBase64 = (b: Uint8Array): string => base64.encode(b);
export const fromBase64 = (s: string): Uint8Array => base64.decode(s);
export const toHex = (b: Uint8Array): string => hex.encode(b);
export const fromHex = (s: string): Uint8Array => hex.decode(s);

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** A 32-byte Solana address in base58. */
export function isAddress(s: unknown): s is string {
  if (typeof s !== 'string' || s.length < 32 || s.length > 44) return false;
  try {
    return fromBase58(s).length === 32;
  } catch {
    return false;
  }
}
