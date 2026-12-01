import { getAddress, isAddress, isHex, size, type Address, type Hex } from "viem";
import { parseMetaAddress, type MetaAddress } from "./meta-address";

/*
 * Shareable payment inputs.
 *   Pay link:  https://<app>/pay#to=st:elysium:0x…           (identity only)
 *   Request:   https://<app>/pay#req=<base64url payload>      (see requests.ts, Milestone 7)
 *   Receipt:   shade-receipt:<chainId>:<stealthAddress>:<ephemeralPublicKey>[:<txHash>]
 * Fragments are never sent to a server, so links leak nothing to the host.
 */

export type PaymentInput =
  | { kind: "meta"; meta: MetaAddress; chain?: string }
  | { kind: "address"; address: Address }
  | { kind: "request"; encoded: string };

function metaInput(text: string): PaymentInput {
  const { chain, spendingPublicKey, viewingPublicKey } = parseMetaAddress(text);
  return { kind: "meta", meta: { spendingPublicKey, viewingPublicKey }, ...(chain ? { chain } : {}) };
}

function fragmentParams(text: string): URLSearchParams | null {
  const i = text.indexOf("#");
  if (i < 0) return null;
  return new URLSearchParams(text.slice(i + 1));
}

/** Interpret whatever a payer pasted: a SHADE link, an ERC-5564 meta-address, or a plain 0x address. */
export function parsePaymentInput(raw: string): PaymentInput {
  const text = raw.trim();
  if (!text) throw new Error("Enter a pay link, stealth meta-address or wallet address");
  const params = /^https?:\/\//i.test(text) || text.startsWith("#") || text.startsWith("/") ? fragmentParams(text) : null;
  if (params) {
    const to = params.get("to");
    if (to) return metaInput(to);
    const req = params.get("req");
    if (req) return { kind: "request", encoded: req };
    throw new Error("This link does not contain a SHADE payment");
  }
  if (/^st:/i.test(text)) return metaInput(text);
  if (isAddress(text, { strict: false })) return { kind: "address", address: getAddress(text) };
  if (isHex(text) && (size(text) === 66 || size(text) === 33)) return metaInput(text);
  throw new Error("Not a recognised pay link, stealth meta-address or address");
}

export interface PaymentReceipt {
  chainId: number;
  stealthAddress: Address;
  ephemeralPublicKey: Hex;
  txHash?: Hex;
}

export function encodeReceipt(r: PaymentReceipt): string {
  return ["shade-receipt", r.chainId, r.stealthAddress, r.ephemeralPublicKey, ...(r.txHash ? [r.txHash] : [])].join(":");
}

export function decodeReceipt(text: string): PaymentReceipt {
  const t = text.trim().replace(/^.*#receipt=/, "");
  const parts = decodeURIComponent(t).split(":");
  if (parts[0] !== "shade-receipt" || parts.length < 4 || parts.length > 5) throw new Error("Not a SHADE receipt");
  const [, chain, stealth, eph, tx] = parts;
  const chainId = Number(chain);
  if (!Number.isSafeInteger(chainId) || chainId <= 0) throw new Error("Receipt has an invalid chain id");
  if (!isAddress(stealth!, { strict: false })) throw new Error("Receipt has an invalid address");
  if (!isHex(eph) || size(eph) !== 33) throw new Error("Receipt has an invalid ephemeral key");
  if (tx !== undefined && (!isHex(tx) || size(tx) !== 32)) throw new Error("Receipt has an invalid transaction hash");
  return { chainId, stealthAddress: getAddress(stealth!), ephemeralPublicKey: eph, ...(tx ? { txHash: tx as Hex } : {}) };
}
