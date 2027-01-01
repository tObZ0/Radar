import * as ml from "xlayer-pqc/ml-dsa";
import * as slh from "xlayer-pqc/slh-dsa";
import type { AlgorithmId } from "./algorithms";
import { QryptError } from "./errors";

/**
 * Thin dispatch over the official X Layer SDK. No cryptography is implemented here.
 * In the browser this runs inside a Web Worker (see pqc.worker.ts).
 */
export interface KeyPair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

const sdk = (algorithm: AlgorithmId) => (algorithm === "ML-DSA-65" ? ml : slh);

function translate(error: unknown): never {
  if (error instanceof ml.MlDsaError || error instanceof slh.SlhDsaError) {
    const message =
      error.code === "INCONSISTENT_SIGNING_KEY"
        ? "This private key is damaged or is not a real key for this algorithm: its parts do not match each other."
        : `${error.message.charAt(0).toUpperCase()}${error.message.slice(1)}.`;
    throw new QryptError(error.code, message);
  }
  throw error;
}

export const engine = {
  generate(algorithm: AlgorithmId): KeyPair {
    return sdk(algorithm).generate();
  },
  publicKeyOf(algorithm: AlgorithmId, secretKey: Uint8Array): Uint8Array {
    try {
      return sdk(algorithm).getPublicKey(secretKey);
    } catch (e) {
      translate(e);
    }
  },
  /** Hedged signing: fresh randomness each time, the default in both standards. */
  sign(algorithm: AlgorithmId, secretKey: Uint8Array, payload: Uint8Array): Uint8Array {
    try {
      return sdk(algorithm).sign(secretKey, payload);
    } catch (e) {
      translate(e);
    }
  },
  verify(algorithm: AlgorithmId, publicKey: Uint8Array, payload: Uint8Array, signature: Uint8Array): boolean {
    try {
      return sdk(algorithm).verify(publicKey, payload, signature);
    } catch (e) {
      translate(e);
    }
  },
};

export type Engine = typeof engine;
