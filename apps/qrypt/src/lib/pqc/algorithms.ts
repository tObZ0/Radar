import * as ml from "xlayer-pqc/ml-dsa";
import * as slh from "xlayer-pqc/slh-dsa";

export const ALGORITHM_IDS = ["ML-DSA-65", "SLH-DSA-SHA2-128s"] as const;
export type AlgorithmId = (typeof ALGORITHM_IDS)[number];

export interface AlgorithmInfo {
  id: AlgorithmId;
  standard: "FIPS 204" | "FIPS 205";
  standardUrl: string;
  formerName: string;
  family: string;
  summary: string;
  tradeoff: string;
  publicKeyBytes: number;
  secretKeyBytes: number;
  signatureBytes: number;
  /** Set when the X Layer precompile accepts only one message length. */
  fixedMessageBytes?: number;
  /** Identifier used by the QryptVerifier contract. */
  contractId: 1 | 2;
  precompile: `0x${string}`;
  precompileLayout: string;
}

/** Sizes and addresses come from the official SDK, never retyped here. */
export const ALGORITHMS: Record<AlgorithmId, AlgorithmInfo> = {
  "ML-DSA-65": {
    id: "ML-DSA-65",
    standard: "FIPS 204",
    standardUrl: "https://csrc.nist.gov/pubs/fips/204/final",
    formerName: "CRYSTALS-Dilithium",
    family: "Module lattices",
    summary: "The general-purpose choice. Signs in milliseconds, at the cost of a public key of about 2 KB.",
    tradeoff: "Fast, with a large public key",
    publicKeyBytes: ml.PK_LEN,
    secretKeyBytes: ml.SK_LEN,
    signatureBytes: ml.SIG_LEN,
    contractId: 1,
    precompile: ml.ML_DSA_PRECOMPILE_ADDRESS_HEX as `0x${string}`,
    precompileLayout: "publicKey ‖ signature ‖ message",
  },
  "SLH-DSA-SHA2-128s": {
    id: "SLH-DSA-SHA2-128s",
    standard: "FIPS 205",
    standardUrl: "https://csrc.nist.gov/pubs/fips/205/final",
    formerName: "SPHINCS+",
    family: "Hash functions only",
    summary: "The conservative choice. Its security rests only on SHA-256. The public key is 32 bytes, but signing takes seconds.",
    tradeoff: "Tiny key, slow signing, larger signature",
    publicKeyBytes: slh.PK_LEN,
    secretKeyBytes: slh.SK_LEN,
    signatureBytes: slh.SIG_LEN,
    fixedMessageBytes: slh.MSG_LEN,
    contractId: 2,
    precompile: slh.SLH_DSA_PRECOMPILE_ADDRESS_HEX as `0x${string}`,
    precompileLayout: "publicKey ‖ message ‖ signature",
  },
};

export function isAlgorithmId(value: unknown): value is AlgorithmId {
  return ALGORITHM_IDS.includes(value as AlgorithmId);
}
