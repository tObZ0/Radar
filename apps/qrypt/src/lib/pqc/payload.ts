import { sha256 } from "@noble/hashes/sha2.js";
import { ALGORITHMS, type AlgorithmId } from "./algorithms";
import { fromBase64, fromHex, type MessageEncoding } from "./encoding";
import { QryptError } from "./errors";

/**
 * What is handed to the signature algorithm:
 * - "sha256": the 32-byte SHA-256 digest of the message. Works with both X Layer precompiles.
 * - "raw": the message bytes themselves. The SLH-DSA precompile accepts only 32 bytes.
 *
 * Both use the pure signature mode with an empty context. "sha256" is an application-level
 * digest, not the HashML-DSA / HashSLH-DSA pre-hash mode from the standards.
 */
export type PayloadMode = "sha256" | "raw";

export const MAX_MESSAGE_BYTES = 64 * 1024;

export interface MessageInput {
  text: string;
  encoding: MessageEncoding;
  mode: PayloadMode;
}

export interface PreparedPayload {
  message: Uint8Array;
  digest: Uint8Array;
  /** The exact bytes that are signed and verified. */
  payload: Uint8Array;
}

export function decodeMessage(text: string, encoding: MessageEncoding): Uint8Array {
  if (encoding === "utf8") return new TextEncoder().encode(text);
  return encoding === "hex" ? fromHex(text, "Message") : fromBase64(text, "Message");
}

export function preparePayload(algorithm: AlgorithmId, input: MessageInput): PreparedPayload {
  const message = decodeMessage(input.text, input.encoding);
  if (message.length === 0) throw new QryptError("EMPTY_MESSAGE", "Enter a message first.");
  if (message.length > MAX_MESSAGE_BYTES) {
    throw new QryptError("MESSAGE_TOO_LARGE", `The message is ${message.length.toLocaleString("en")} bytes. The limit here is ${MAX_MESSAGE_BYTES.toLocaleString("en")}.`);
  }
  const digest = sha256(message);
  const payload = input.mode === "sha256" ? digest : message;
  const fixed = ALGORITHMS[algorithm].fixedMessageBytes;
  if (fixed !== undefined && payload.length !== fixed) {
    throw new QryptError(
      "INVALID_LENGTH",
      `On X Layer, ${algorithm} signs exactly ${fixed} bytes, and this message is ${payload.length.toLocaleString("en")}. Choose “SHA-256 digest” to sign a message of any length.`,
    );
  }
  return { message, digest, payload };
}
