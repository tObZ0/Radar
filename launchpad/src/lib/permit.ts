// Launch terms, permit digests and ML-DSA-65 signing/verification.
// Shared by the server, the browser (verification only) and the contract tests.
import { keccak_256 } from "@noble/hashes/sha3.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { concatHex, encodeAbiParameters, getAddress, hexToBytes, keccak256, toBytes, toHex, type Address, type Hex } from "viem";

export const ADDRESS_SUFFIX = "d565";
export const PERMIT_TTL_SECONDS = 15 * 60;
export const SIGNATURE_BYTES = 3309;
export const PUBLIC_KEY_BYTES = 1952;
export const KIND_INDEX = { taxfree: 0, taxed: 1, fair: 2 } as const;
export const KIND_BY_INDEX = ["taxfree", "taxed", "fair"] as const;

export interface LaunchTerms {
  creator: Address; kind: number; name: string; symbol: string; metadataHash: Hex; quote: Address;
  target: bigint; buyTaxBps: number; sellTaxBps: number; maxSharesPerWallet: number; salt: Hex;
}
export interface PermitDomain { chainId: number; gate: Address; factory: Address }

const PERMIT_TYPEHASH = keccak256(toBytes("LaunchPermit(uint256 chainId,address gate,address factory,bytes32 termsHash,bytes32 permitId,uint64 expiresAt)"));
const termsAbi = [{
  type: "tuple", components: [
    { name: "creator", type: "address" }, { name: "kind", type: "uint8" }, { name: "name", type: "string" },
    { name: "symbol", type: "string" }, { name: "metadataHash", type: "bytes32" }, { name: "quote", type: "address" },
    { name: "target", type: "uint256" }, { name: "buyTaxBps", type: "uint16" }, { name: "sellTaxBps", type: "uint16" },
    { name: "maxSharesPerWallet", type: "uint32" }, { name: "salt", type: "bytes32" },
  ],
}] as const;

export const hashTerms = (t: LaunchTerms): Hex => keccak256(encodeAbiParameters(termsAbi, [t]));

export function permitDigest(d: PermitDomain, termsHash: Hex, permitId: Hex, expiresAt: bigint): Hex {
  return keccak256(encodeAbiParameters(
    [{ type: "bytes32" }, { type: "uint256" }, { type: "address" }, { type: "address" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint64" }],
    [PERMIT_TYPEHASH, BigInt(d.chainId), d.gate, d.factory, termsHash, permitId, expiresAt],
  ));
}

export function keysFromSeed(seed: Hex) {
  const bytes = hexToBytes(seed);
  if (bytes.length !== 32) throw new Error("Permit signing seed must be 32 bytes of hex");
  return ml_dsa65.keygen(bytes);
}
export const signDigest = (digest: Hex, secretKey: Uint8Array): Hex => toHex(ml_dsa65.sign(hexToBytes(digest), secretKey));

export function verifyDigest(digest: Hex, signature: Hex, publicKey: Hex | Uint8Array): boolean {
  try {
    return ml_dsa65.verify(hexToBytes(signature), hexToBytes(digest), typeof publicKey === "string" ? hexToBytes(publicKey) : publicKey);
  } catch {
    return false;
  }
}

/** Token address for a creator and salt. Matches LaunchFactory.predictToken (an ERC-1167 clone via CREATE2). */
export function predictToken(factory: Address, tokenImpl: Address, creator: Address, salt: Hex): Address {
  const bound = keccak256(encodeAbiParameters([{ type: "address" }, { type: "bytes32" }], [creator, salt]));
  return getAddress(`0x${create2(factory, bound, cloneHash(tokenImpl)).slice(26)}`);
}
const cloneHash = (impl: Address) => keccak256(concatHex(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", impl, "0x5af43d82803e903d91602b57fd5bf3"]));
const create2 = (factory: Address, salt: Hex, hash: Hex) => keccak256(concatHex(["0xff", factory, salt, hash]));

/** Finds a salt whose token address ends in the platform suffix. About 65,536 attempts on average. */
export async function mineSalt(factory: Address, tokenImpl: Address, creator: Address): Promise<{ salt: Hex; token: Address }> {
  // Fixed byte buffers: hex round trips would dominate the search.
  const inner = new Uint8Array(64);
  inner.set(hexToBytes(creator), 12);
  inner.set(crypto.getRandomValues(new Uint8Array(28)), 32);
  const outer = new Uint8Array(85);
  outer[0] = 0xff;
  outer.set(hexToBytes(factory), 1);
  outer.set(hexToBytes(cloneHash(tokenImpl)), 53);
  const counter = new DataView(inner.buffer, 60, 4);
  const [hi, lo] = hexToBytes(`0x${ADDRESS_SUFFIX}`);
  for (let i = 0; i < 4_000_000; i++) {
    counter.setUint32(0, i);
    outer.set(keccak_256(inner), 21);
    const h = keccak_256(outer);
    if (h[30] === hi && h[31] === lo) return { salt: toHex(inner.subarray(32)), token: getAddress(toHex(h.subarray(12))) };
    // Yield regularly so one launch cannot stall other requests.
    if (i % 4096 === 4095) await new Promise((r) => setTimeout(r, 0));
  }
  throw new Error("Could not find a matching address. Try again.");
}
