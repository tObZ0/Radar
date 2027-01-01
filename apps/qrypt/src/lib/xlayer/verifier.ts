import {
  BaseError,
  ContractFunctionRevertedError,
  InsufficientFundsError,
  UserRejectedRequestError,
  isAddress,
  keccak256,
  parseEventLogs,
  type Address,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import { ALGORITHMS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { toHex } from "@/lib/pqc/encoding";
import { QryptError } from "@/lib/pqc/errors";
import type { SignedTriple } from "./precompile";
import { qryptVerifierAbi, qryptVerifierRuntimeBytecode } from "./verifier-artifact";

const configured = process.env.NEXT_PUBLIC_QRYPT_VERIFIER_ADDRESS?.trim();
/** Testnet address of a deployed QryptVerifier, if this site was configured with one. */
export const CONFIGURED_VERIFIER: Address | null = configured && isAddress(configured) ? configured : null;

export function verifierArgs(algorithm: AlgorithmId, t: SignedTriple) {
  return [ALGORITHMS[algorithm].contractId, toHex(t.publicKey), toHex(t.payload), toHex(t.signature)] as const;
}

/** True only if the code at the address is exactly this repository's compiled contract. */
export async function isGenuineVerifier(client: Pick<PublicClient, "getCode">, address: Address): Promise<boolean> {
  return (await client.getCode({ address })) === qryptVerifierRuntimeBytecode;
}

export interface VerificationRecord {
  submitter: Address;
  algorithm: number;
  messageHash: `0x${string}`;
  publicKeyHash: `0x${string}`;
}

/** Reads the event out of a real receipt and checks that it is about this signature. */
export function readVerificationEvent(
  receipt: Pick<TransactionReceipt, "logs">,
  contract: Address,
  algorithm: AlgorithmId,
  t: Pick<SignedTriple, "publicKey" | "payload">,
): VerificationRecord | null {
  const logs = parseEventLogs({ abi: qryptVerifierAbi, eventName: "SignatureVerified", logs: receipt.logs });
  const match = logs.find(
    (log) =>
      log.address.toLowerCase() === contract.toLowerCase() &&
      log.args.algorithm === ALGORITHMS[algorithm].contractId &&
      log.args.messageHash === keccak256(t.payload) &&
      log.args.publicKeyHash === keccak256(t.publicKey),
  );
  return match?.args ?? null;
}

/** Turns wallet and contract failures into something a person can act on. */
export function explainTxError(error: unknown): QryptError {
  if (error instanceof QryptError) return error;
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return new QryptError("USER_REJECTED", "You declined the request in your wallet. Nothing was sent.");
    if (error.walk((e) => e instanceof InsufficientFundsError)) return new QryptError("INSUFFICIENT_FUNDS", "This account does not have enough test OKB to pay for gas.");
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name === "SignatureRejected") return new QryptError(name, "The precompile rejected this signature, so the contract reverted. No record was created.");
      if (name === "PrecompileUnavailable") return new QryptError(name, "The verification precompile did not respond on this network. No record was created.");
      if (name) return new QryptError(name, `The contract rejected the input (${name}). No record was created.`);
    }
    return new QryptError("TX_FAILED", error.shortMessage);
  }
  return new QryptError("TX_FAILED", "The wallet reported an unknown error.");
}
