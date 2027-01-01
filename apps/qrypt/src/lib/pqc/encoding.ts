import { QryptError } from "./errors";

export type ByteEncoding = "hex" | "base64";
export type MessageEncoding = "utf8" | ByteEncoding;

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));

export function toHex(bytes: Uint8Array): `0x${string}` {
  let out = "";
  for (const b of bytes) out += HEX[b];
  return `0x${out}`;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function encodeBytes(bytes: Uint8Array, encoding: ByteEncoding): string {
  return encoding === "hex" ? toHex(bytes) : toBase64(bytes);
}

export function fromHex(input: string, what = "Value"): Uint8Array {
  const s = input.replace(/\s+/g, "").replace(/^0x/i, "");
  const bad = s.search(/[^0-9a-fA-F]/);
  if (bad !== -1) throw new QryptError("INVALID_HEX", `${what} is not valid hex: unexpected character at position ${bad + 1}.`);
  if (s.length % 2 !== 0) throw new QryptError("INVALID_HEX", `${what} is not valid hex: it has an odd number of digits, so a character is missing or extra.`);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** Strict standard or URL-safe Base64. Padding may be omitted. */
export function fromBase64(input: string, what = "Value"): Uint8Array {
  const s = input.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const invalid = () => new QryptError("INVALID_BASE64", `${what} is not valid Base64.`);
  if (!/^[A-Za-z0-9+/]*$/.test(s) || s.length % 4 === 1) throw invalid();
  const bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  // Reject non-canonical trailing bits, so that one value has exactly one encoding.
  if (toBase64(bytes).replace(/=+$/, "") !== s) throw invalid();
  return bytes;
}

/**
 * Decodes a key or signature pasted as hex or Base64 and checks its length.
 * Text made only of hex digits is read as hex, unless only the Base64 reading has the right length.
 */
export function decodeFixed(input: string, expected: number, what: string): { bytes: Uint8Array; encoding: ByteEncoding } {
  const s = input.replace(/\s+/g, "");
  if (!s) throw new QryptError("EMPTY_INPUT", `${what} is empty.`);
  const prefixed = /^0x/i.test(s);
  if (prefixed || /^[0-9a-fA-F]+$/.test(s)) {
    if (!prefixed && s.length !== expected * 2) {
      try {
        const bytes = fromBase64(s);
        if (bytes.length === expected) return { bytes, encoding: "base64" };
      } catch {
        // Not Base64 either; report the hex problem below.
      }
    }
    return { bytes: checkLength(fromHex(s, what), expected, what), encoding: "hex" };
  }
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(s, what);
  } catch {
    throw new QryptError("INVALID_ENCODING", `${what} is neither valid hex nor valid Base64.`);
  }
  return { bytes: checkLength(bytes, expected, what), encoding: "base64" };
}

function checkLength(bytes: Uint8Array, expected: number, what: string): Uint8Array {
  if (bytes.length !== expected) {
    throw new QryptError("INVALID_LENGTH", `${what} has the wrong length: expected ${expected.toLocaleString("en")} bytes, got ${bytes.length.toLocaleString("en")}.`);
  }
  return bytes;
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}
