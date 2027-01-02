import { equalBytes, fromBase64, isAddress, toBase64, utf8 } from './bytes';
import { isPublicKey } from './signing';

export const RECORD_VERSION = 'sealpad-record-v3';
/** Both venues mint with 6 decimals. */
export const TOKEN_DECIMALS = 6;
/** pump.fun mints a fixed supply. */
export const PUMP_SUPPLY = '1000000000';
export const NAME_MAX_BYTES = 32;
export const TICKER_MAX_BYTES = 10;
const MAX_SUPPLY = (2n ** 64n - 1n) / 10n ** BigInt(TOKEN_DECIMALS);

export const VENUES = ['pump.fun', 'meteora'] as const;
export type Venue = (typeof VENUES)[number];

export interface LaunchRecord {
  name: string;
  ticker: string;
  /** Whole tokens, decimal digits. */
  supply: string;
  /** Solana address, base58. */
  creator: string;
  /** The coin's address, base58. */
  mint: string;
  /** ML-DSA-44 public key, then the SLH-DSA-128s one if the seal has a second signature. */
  publicKey: Uint8Array;
  venue: Venue;
}

export type FieldErrors = Partial<Record<keyof LaunchRecord, string>>;

// Control, format (zero-width, bidi), surrogate, private-use, line and paragraph separators.
const HIDDEN = /[\p{C}\p{Zl}\p{Zp}]/u;

function textError(value: string, label: string, maxBytes: number): string | undefined {
  if (!value) return `${label} is required.`;
  if (HIDDEN.test(value)) return `${label} contains a hidden or control character.`;
  if (value !== value.trim()) return `${label} starts or ends with a space.`;
  if (value !== value.normalize('NFC')) return `${label} is not in Unicode NFC form.`;
  if (utf8(value).length > maxBytes) return `${label} is longer than ${maxBytes} bytes.`;
  return undefined;
}

export function recordErrors(r: LaunchRecord): FieldErrors {
  const e: FieldErrors = {};
  const name = textError(r.name, 'Name', NAME_MAX_BYTES);
  if (name) e.name = name;
  const ticker = textError(r.ticker, 'Ticker', TICKER_MAX_BYTES);
  if (ticker) e.ticker = ticker;
  if (!/^[1-9][0-9]{0,19}$/.test(r.supply)) e.supply = 'Supply must be a whole number above zero.';
  else if (BigInt(r.supply) > MAX_SUPPLY) e.supply = `Supply cannot exceed ${MAX_SUPPLY}.`;
  else if (r.venue === 'pump.fun' && r.supply !== PUMP_SUPPLY)
    e.supply = 'pump.fun always mints 1,000,000,000 tokens.';
  if (!isAddress(r.creator)) e.creator = 'Creator must be a Solana address.';
  if (!isAddress(r.mint)) e.mint = 'Contract address must be a Solana address.';
  if (!isPublicKey(r.publicKey)) e.publicKey = 'Public key has the wrong length.';
  if (!VENUES.includes(r.venue)) e.venue = 'Unknown trade venue.';
  return e;
}

/** The exact bytes that get signed. See SPEC.md, section 1. */
export function encodeRecord(r: LaunchRecord): Uint8Array {
  const first = Object.values(recordErrors(r))[0];
  if (first) throw new Error(first);
  return utf8(
    JSON.stringify({
      v: RECORD_VERSION,
      name: r.name,
      ticker: r.ticker,
      supply: r.supply,
      creator: r.creator,
      mint: r.mint,
      publicKey: toBase64(r.publicKey),
      venue: r.venue,
    }),
  );
}

/** Strict: bytes that are not exactly what `encodeRecord` would produce are rejected. */
export function decodeRecord(bytes: Uint8Array): LaunchRecord {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
  } catch {
    throw new Error('The record is not valid UTF-8 JSON.');
  }
  if (j === null || typeof j !== 'object') throw new Error('The record is not a JSON object.');
  if (j.v !== RECORD_VERSION) throw new Error(`The record version is not ${RECORD_VERSION}.`);
  for (const k of ['name', 'ticker', 'supply', 'creator', 'mint', 'publicKey', 'venue'])
    if (typeof j[k] !== 'string') throw new Error(`The record has no valid "${k}".`);
  let publicKey: Uint8Array;
  try {
    publicKey = fromBase64(j.publicKey as string);
  } catch {
    throw new Error('The public key in the record is not valid base64.');
  }
  const record: LaunchRecord = {
    name: j.name as string,
    ticker: j.ticker as string,
    supply: j.supply as string,
    creator: j.creator as string,
    mint: j.mint as string,
    publicKey,
    venue: j.venue as Venue,
  };
  if (!equalBytes(encodeRecord(record), bytes))
    throw new Error('The record is not in canonical form.');
  return record;
}
