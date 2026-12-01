import type { Address, Hex } from "viem";

/** ERC-5564 scheme 1: secp256k1 with view tags. The only scheme SHADE implements. */
export const SCHEME_ID_SECP256K1 = 1n;

/** Canonical CREATE2 singletons (same address on every chain where deployed). */
export const CANONICAL_ANNOUNCER_ADDRESS: Address = "0x55649E01B5Df198D18D95b5cc5051630cfD45564";
export const CANONICAL_REGISTRY_ADDRESS: Address = "0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538";

/** keccak256("Announcement(uint256,address,address,bytes,bytes)") */
export const ANNOUNCEMENT_TOPIC: Hex = "0x5f0eab8057630ba7676c49b4f21a0231414e79474595be8e4c432fbf6bf0f4e7";
/** keccak256("StealthMetaAddressSet(address,uint256,bytes)") */
export const STEALTH_META_ADDRESS_SET_TOPIC: Hex = "0x4e739a47dfa4fd3cfa92f8fe760cebe125565927e5c422cb28e7aa388a067af9";

/** ERC-5564 metadata markers for native-currency transfers. */
export const NATIVE_FUNCTION_IDENTIFIER: Hex = "0xeeeeeeee";
export const NATIVE_TOKEN_ADDRESS: Address = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
/** transfer(address,uint256) */
export const ERC20_TRANSFER_SELECTOR: Hex = "0xa9059cbb";

/**
 * Deployments verified live against each chain's RPC (bytecode fingerprint + deployment
 * block found by archive binary search). See docs/shade/RESEARCH.md and
 * scripts/shade/verify-elysium.mjs. Chains absent here have no verified deployment.
 */
export const VERIFIED_DEPLOYMENTS: Readonly<
  Record<number, { announcer: { address: Address; startBlock: bigint }; registry: { address: Address; startBlock: bigint } }>
> = {
  99901: {
    announcer: { address: CANONICAL_ANNOUNCER_ADDRESS, startBlock: 781319n },
    registry: { address: CANONICAL_REGISTRY_ADDRESS, startBlock: 781450n },
  },
};
