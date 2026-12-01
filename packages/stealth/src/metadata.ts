import { concat, getAddress, hexToBytes, keccak256, numberToHex, size, slice, toHex, type Address, type Hex } from "viem";
import { ERC20_TRANSFER_SELECTOR, NATIVE_FUNCTION_IDENTIFIER, NATIVE_TOKEN_ADDRESS } from "./constants";

/*
 * ERC-5564 announcement metadata.
 *   byte 0       view tag
 *   bytes 1–4    function identifier (0xeeeeeeee for native currency, else the token call selector)
 *   bytes 5–24   token address (0xEeee…EEeE for native)
 *   bytes 25–56  amount
 *   bytes 57–    optional extension. SHADE writes: "SHD" | version 0x01 | 8-byte invoice tag.
 */

export type Asset = { kind: "native" } | { kind: "erc20"; token: Address };

export interface DecodedMetadata {
  viewTag: number;
  kind: "native" | "erc20" | "unknown";
  selector?: Hex;
  token?: Address;
  amount?: bigint;
  extension?: Hex;
  invoiceTag?: Hex;
}

export const SHADE_EXTENSION_MAGIC: Hex = "0x534844"; // "SHD"
export const SHADE_EXTENSION_VERSION = 1;
export const INVOICE_TAG_BYTES = 8;

export function encodeMetadata(args: { viewTag: number; asset: Asset; amount: bigint; invoiceTag?: Hex }): Hex {
  const { viewTag, asset, amount, invoiceTag } = args;
  if (!Number.isInteger(viewTag) || viewTag < 0 || viewTag > 255) throw new Error("View tag must be one byte");
  if (amount < 0n || amount >= 2n ** 256n) throw new Error("Amount out of range");
  const parts: Hex[] = [
    numberToHex(viewTag, { size: 1 }),
    asset.kind === "native" ? NATIVE_FUNCTION_IDENTIFIER : ERC20_TRANSFER_SELECTOR,
    asset.kind === "native" ? NATIVE_TOKEN_ADDRESS : getAddress(asset.token),
    numberToHex(amount, { size: 32 }),
  ];
  if (invoiceTag) {
    if (size(invoiceTag) !== INVOICE_TAG_BYTES) throw new Error("Invoice tag must be 8 bytes");
    parts.push(SHADE_EXTENSION_MAGIC, numberToHex(SHADE_EXTENSION_VERSION, { size: 1 }), invoiceTag);
  }
  return concat(parts);
}

/** Tolerant decoder: any announcement from any app yields at least a view tag. */
export function decodeMetadata(metadata: Hex): DecodedMetadata {
  const bytes = hexToBytes(metadata);
  if (bytes.length === 0) return { viewTag: -1, kind: "unknown" };
  const out: DecodedMetadata = { viewTag: bytes[0]!, kind: "unknown" };
  if (bytes.length < 57) return out;
  const selector = slice(metadata, 1, 5);
  const token = getAddress(slice(metadata, 5, 25));
  const amount = BigInt(slice(metadata, 25, 57));
  out.selector = selector;
  if (selector === NATIVE_FUNCTION_IDENTIFIER && token === NATIVE_TOKEN_ADDRESS) {
    Object.assign(out, { kind: "native", amount });
  } else if (selector === ERC20_TRANSFER_SELECTOR) {
    Object.assign(out, { kind: "erc20", token, amount });
  }
  if (bytes.length > 57) {
    const ext = slice(metadata, 57);
    out.extension = ext;
    if (
      bytes.length === 57 + 4 + INVOICE_TAG_BYTES &&
      slice(ext, 0, 3) === SHADE_EXTENSION_MAGIC &&
      Number(slice(ext, 3, 4)) === SHADE_EXTENSION_VERSION
    ) {
      out.invoiceTag = slice(ext, 4);
    }
  }
  return out;
}

/**
 * Private invoice tag: only the payer (who knows the ECDH secret) and the recipient (who
 * recomputes it while scanning) can link the on-chain payment to an invoice id. Observers who
 * somehow learn the invoice id still cannot test announcements against it.
 */
export function invoiceTag(sharedSecretHash: Hex, invoiceId: Hex): Hex {
  if (size(sharedSecretHash) !== 32) throw new Error("Shared secret hash must be 32 bytes");
  if (size(invoiceId) !== 16) throw new Error("Invoice id must be 16 bytes");
  return slice(keccak256(concat([toHex("shade/invoice-tag/v1"), sharedSecretHash, invoiceId])), 0, INVOICE_TAG_BYTES);
}
