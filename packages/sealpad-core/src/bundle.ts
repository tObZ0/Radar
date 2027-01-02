import { fromBase58, fromBase64, isAddress, toBase58, toBase64 } from './bytes';

export const BUNDLE_FORMAT = 'sealpad-bundle-v3';
export const NETWORKS = ['devnet', 'mainnet'] as const;
export type Network = (typeof NETWORKS)[number];

/** Everything published for a coin. See SPEC.md, section 5. */
export interface Bundle {
  /** The exact signed bytes. */
  record: Uint8Array;
  signature: Uint8Array;
  publicKey: Uint8Array;
  /** Ed25519 signature by the creator wallet over the wallet statement. A seal is not valid without it. */
  walletSignature?: Uint8Array;
  /** Unsigned hints: where to look, never evidence. */
  mint?: string;
  network?: Network;
  pool?: string;
}

export function encodeBundle(b: Bundle): string {
  return JSON.stringify(
    {
      format: BUNDLE_FORMAT,
      record: toBase64(b.record),
      signature: toBase64(b.signature),
      publicKey: toBase64(b.publicKey),
      ...(b.walletSignature && { walletSignature: toBase58(b.walletSignature) }),
      ...(b.mint && { mint: b.mint }),
      ...(b.network && { network: b.network }),
      ...(b.pool && { pool: b.pool }),
    },
    null,
    2,
  );
}

export const MAX_BUNDLE_CHARS = 40_000;

export function decodeBundle(text: string): Bundle {
  if (text.length > MAX_BUNDLE_CHARS) throw new Error('This is too large to be a Sealpad record.');
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error('This is not a Sealpad record file: it is not JSON.');
  }
  if (j?.format !== BUNDLE_FORMAT)
    throw new Error(`This is not a Sealpad record file: its format is not ${BUNDLE_FORMAT}.`);
  const field = (k: string, decode: (s: string) => Uint8Array): Uint8Array => {
    try {
      return decode(j[k] as string);
    } catch {
      throw new Error(`The record file has no readable "${k}".`);
    }
  };
  const bundle: Bundle = {
    record: field('record', fromBase64),
    signature: field('signature', fromBase64),
    publicKey: field('publicKey', fromBase64),
  };
  if (j.walletSignature !== undefined)
    bundle.walletSignature = field('walletSignature', fromBase58);
  if (isAddress(j.mint)) bundle.mint = j.mint;
  if (isAddress(j.pool)) bundle.pool = j.pool;
  if (NETWORKS.includes(j.network as Network)) bundle.network = j.network as Network;
  return bundle;
}
