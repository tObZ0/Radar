import { size, type Address, type Hex, type PublicClient } from "viem";
import {
  SCHEME_ID_SECP256K1,
  erc6538RegistryAbi,
  metaAddressFingerprint,
  parseMetaAddress,
  parsePaymentInput,
  type MetaAddress,
} from "@shade/stealth";

export interface ResolvedRecipient {
  meta: MetaAddress;
  fingerprint: string;
  source: "link" | "meta-address" | "registry";
  /** Wallet whose ERC-6538 entry was used (registry source only). */
  registrant?: Address;
}

export class RecipientError extends Error {}

/**
 * Turn user input into a stealth meta-address. Plain 0x addresses are resolved through the
 * ERC-6538 registry; if the owner never published keys we refuse rather than paying the public
 * address, which would defeat the purpose.
 */
export async function resolveRecipient(input: string, opts: { client?: PublicClient; registry?: Address }): Promise<ResolvedRecipient> {
  let parsed;
  try {
    parsed = parsePaymentInput(input);
  } catch (e) {
    throw new RecipientError(e instanceof Error ? e.message : String(e));
  }
  if (parsed.kind === "meta") {
    return {
      meta: parsed.meta,
      fingerprint: metaAddressFingerprint(parsed.meta),
      source: /^https?:|^#|^\//i.test(input.trim()) ? "link" : "meta-address",
    };
  }
  if (parsed.kind === "request") {
    throw new RecipientError("This is a payment request link. Open it to pay the request.");
  }
  if (!opts.client || !opts.registry) throw new RecipientError("The stealth registry is not available on this network, so plain addresses cannot be paid privately.");
  const bytes = (await opts.client.readContract({
    address: opts.registry,
    abi: erc6538RegistryAbi,
    functionName: "stealthMetaAddressOf",
    args: [parsed.address, SCHEME_ID_SECP256K1],
  })) as Hex;
  if (size(bytes) === 0) {
    throw new RecipientError("This address has not published a stealth identity. Ask the recipient for their SHADE pay link instead.");
  }
  const meta = parseMetaAddress(bytes);
  return { meta: { spendingPublicKey: meta.spendingPublicKey, viewingPublicKey: meta.viewingPublicKey }, fingerprint: metaAddressFingerprint(meta), source: "registry", registrant: parsed.address };
}
