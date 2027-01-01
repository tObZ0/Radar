import { ALGORITHMS, isAlgorithmId, type AlgorithmId } from "./algorithms";
import { decodeFixed, toHex } from "./encoding";
import { QryptError } from "./errors";
import type { PayloadMode } from "./payload";

/** Documented at /docs/formats. All binary fields are 0x-prefixed lowercase hex. */
export interface PublicKeyFile {
  format: "qrypt-public-key";
  version: 1;
  algorithm: AlgorithmId;
  publicKey: string;
}
export interface PrivateKeyFile {
  format: "qrypt-private-key";
  version: 1;
  warning: string;
  algorithm: AlgorithmId;
  publicKey: string;
  secretKey: string;
}
export interface SignatureFile {
  format: "qrypt-signature";
  version: 1;
  algorithm: AlgorithmId;
  /** How the message was turned into the signed bytes. The message itself is not included. */
  payloadMode: PayloadMode;
  messageSha256: string;
  publicKey: string;
  signature: string;
}
export type QryptFile = PublicKeyFile | PrivateKeyFile | SignatureFile;

export function publicKeyFile(algorithm: AlgorithmId, publicKey: Uint8Array): PublicKeyFile {
  return { format: "qrypt-public-key", version: 1, algorithm, publicKey: toHex(publicKey) };
}

export function privateKeyFile(algorithm: AlgorithmId, publicKey: Uint8Array, secretKey: Uint8Array): PrivateKeyFile {
  return {
    format: "qrypt-private-key",
    version: 1,
    warning: "SECRET AND UNENCRYPTED. Anyone with this file can sign as you.",
    algorithm,
    publicKey: toHex(publicKey),
    secretKey: toHex(secretKey),
  };
}

export function signatureFile(s: {
  algorithm: AlgorithmId;
  payloadMode: PayloadMode;
  digest: Uint8Array;
  publicKey: Uint8Array;
  signature: Uint8Array;
}): SignatureFile {
  return {
    format: "qrypt-signature",
    version: 1,
    algorithm: s.algorithm,
    payloadMode: s.payloadMode,
    messageSha256: toHex(s.digest),
    publicKey: toHex(s.publicKey),
    signature: toHex(s.signature),
  };
}

/** Parses and fully validates a QRYPT file. Returns null if the text is not JSON at all. */
export function parseQryptFile(text: string): QryptFile | null {
  if (!text.trimStart().startsWith("{")) return null;
  const invalid = (why: string) => new QryptError("INVALID_FILE", `This is not a valid QRYPT file: ${why}.`);
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw invalid("it is not well-formed JSON");
  }
  const formats = ["qrypt-public-key", "qrypt-private-key", "qrypt-signature"];
  if (!formats.includes(data.format as string)) throw invalid("the “format” field is missing or unknown");
  if (data.version !== 1) throw invalid("only version 1 is supported");
  if (!isAlgorithmId(data.algorithm)) throw invalid("the algorithm is not supported");

  const info = ALGORITHMS[data.algorithm];
  const bytes = (field: string, length: number) => {
    const value = data[field];
    if (typeof value !== "string") throw invalid(`“${field}” is missing`);
    return toHex(decodeFixed(value, length, `“${field}”`).bytes);
  };
  const base = { version: 1 as const, algorithm: data.algorithm, publicKey: bytes("publicKey", info.publicKeyBytes) };
  if (data.format === "qrypt-public-key") return { format: "qrypt-public-key", ...base };
  if (data.format === "qrypt-private-key") {
    return { format: "qrypt-private-key", warning: "", ...base, secretKey: bytes("secretKey", info.secretKeyBytes) };
  }
  if (data.payloadMode !== "sha256" && data.payloadMode !== "raw") throw invalid("“payloadMode” must be “sha256” or “raw”");
  return {
    format: "qrypt-signature",
    ...base,
    payloadMode: data.payloadMode,
    messageSha256: bytes("messageSha256", 32),
    signature: bytes("signature", info.signatureBytes),
  };
}

/**
 * Reads a pasted private key: a QRYPT private key file, or raw hex / Base64.
 * The caller must still check the key itself with `publicKeyOf`.
 */
export function readPrivateKey(text: string, algorithm: AlgorithmId): { secretKey: Uint8Array; declaredPublicKey?: Uint8Array } {
  const file = parseQryptFile(text);
  const info = ALGORITHMS[algorithm];
  if (!file) return { secretKey: decodeFixed(text, info.secretKeyBytes, "Private key").bytes };
  if (file.format !== "qrypt-private-key") throw new QryptError("WRONG_FILE", "This file does not contain a private key.");
  assertAlgorithm(file.algorithm, algorithm);
  return {
    secretKey: decodeFixed(file.secretKey, info.secretKeyBytes, "Private key").bytes,
    declaredPublicKey: decodeFixed(file.publicKey, info.publicKeyBytes, "Public key").bytes,
  };
}

export function assertAlgorithm(actual: AlgorithmId, selected: AlgorithmId): void {
  if (actual !== selected) throw new QryptError("ALGORITHM_MISMATCH", `This file is for ${actual}, but ${selected} is selected.`);
}
