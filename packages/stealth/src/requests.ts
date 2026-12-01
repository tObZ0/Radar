import { secp256k1 } from "@noble/curves/secp256k1.js";
import { bytesToHex, getAddress, hexToBytes, isAddress, isHex, keccak256, recoverMessageAddress, size, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount, publicKeyToAddress } from "viem/accounts";
import { encodeMetaAddress, parseMetaAddress, type MetaAddress } from "./meta-address";
import { invoiceTag } from "./metadata";

/*
 * Signed payment requests and invoices, shared as URL fragments (#req=<base64url>).
 *
 * The payload is signed (EIP-191) with the recipient's *spending* key, so a payer can verify
 * that whoever created the request controls the identity being paid: a tampered amount,
 * asset or memo fails verification, and swapping the meta-address changes the signer.
 * The random `id` doubles as the private invoice id: payments carry
 * invoiceTag(sharedSecret, id) in their announcement metadata, which only the payer and the
 * recipient can compute.
 */

export interface LineItem {
  description: string;
  quantity: number;
  /** Unit price in base units, decimal string. */
  unitPrice: string;
}

export interface RequestBody {
  v: 1;
  kind: "request" | "invoice";
  id: Hex; // 16 random bytes
  chainId: number;
  /** 66-byte stealth meta-address. */
  to: Hex;
  /** "native" or an ERC-20 address. */
  asset: "native" | Address;
  /** Base units, decimal string. Omitted = payer chooses (open request). */
  amount?: string;
  memo?: string;
  createdAt: number; // unix seconds
  expiresAt?: number; // unix seconds
  invoice?: {
    number: string;
    merchant: string;
    customer?: string;
    items: LineItem[];
    dueAt?: number;
    notes?: string;
  };
}

export interface SignedRequest extends RequestBody {
  sig: Hex;
}

const LIMITS = { memo: 280, name: 80, number: 32, notes: 500, items: 50, description: 120 };

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** Deterministic serialisation: fixed key order, absent optionals omitted. */
export function canonicalRequest(b: RequestBody): string {
  const inv = b.invoice;
  const ordered = {
    v: b.v,
    kind: b.kind,
    id: b.id.toLowerCase(),
    chainId: b.chainId,
    to: b.to.toLowerCase(),
    asset: b.asset === "native" ? "native" : b.asset.toLowerCase(),
    ...(b.amount !== undefined ? { amount: b.amount } : {}),
    ...(b.memo ? { memo: b.memo } : {}),
    createdAt: b.createdAt,
    ...(b.expiresAt !== undefined ? { expiresAt: b.expiresAt } : {}),
    ...(inv
      ? {
          invoice: {
            number: inv.number,
            merchant: inv.merchant,
            ...(inv.customer ? { customer: inv.customer } : {}),
            items: inv.items.map((i) => ({ description: i.description, quantity: i.quantity, unitPrice: i.unitPrice })),
            ...(inv.dueAt !== undefined ? { dueAt: inv.dueAt } : {}),
            ...(inv.notes ? { notes: inv.notes } : {}),
          },
        }
      : {}),
  };
  return JSON.stringify(ordered);
}

export const requestDigest = (b: RequestBody): Hex => keccak256(toHex(`SHADE payment request v1\n${canonicalRequest(b)}`));

export function invoiceTotal(items: LineItem[]): bigint {
  return items.reduce((a, i) => a + BigInt(i.unitPrice) * BigInt(i.quantity), 0n);
}

export function newRequestId(): Hex {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
}

/** Validate structure and limits. Throws a readable error. */
export function validateRequestBody(b: RequestBody): void {
  const fail = (m: string): never => {
    throw new Error(`Invalid payment request: ${m}`);
  };
  if (b.v !== 1) fail("unsupported version");
  if (b.kind !== "request" && b.kind !== "invoice") fail("unknown kind");
  if (!isHex(b.id) || size(b.id) !== 16) fail("bad id");
  if (!Number.isSafeInteger(b.chainId) || b.chainId <= 0) fail("bad chain id");
  try {
    if (size(b.to) !== 66) fail("recipient must be a 66-byte meta-address");
    parseMetaAddress(b.to);
  } catch (e) {
    fail(e instanceof Error ? e.message : "bad recipient");
  }
  if (b.asset !== "native" && !isAddress(b.asset)) fail("bad asset");
  if (b.amount !== undefined && (!/^\d{1,78}$/.test(b.amount) || BigInt(b.amount) === 0n)) fail("amount must be a positive integer");
  if (b.memo && b.memo.length > LIMITS.memo) fail("memo too long");
  if (!Number.isSafeInteger(b.createdAt)) fail("bad creation time");
  if (b.expiresAt !== undefined && (!Number.isSafeInteger(b.expiresAt) || b.expiresAt <= b.createdAt)) fail("bad expiry");
  if (b.kind === "invoice") {
    const inv = b.invoice ?? fail("invoice details missing");
    if (!inv.merchant || inv.merchant.length > LIMITS.name) fail("merchant name required (max 80)");
    if (!inv.number || inv.number.length > LIMITS.number) fail("invoice number required (max 32)");
    if (inv.customer && inv.customer.length > LIMITS.name) fail("customer too long");
    if (inv.notes && inv.notes.length > LIMITS.notes) fail("notes too long");
    if (!inv.items.length || inv.items.length > LIMITS.items) fail("1–50 line items required");
    for (const i of inv.items) {
      if (!i.description || i.description.length > LIMITS.description) fail("line item description required (max 120)");
      if (!Number.isSafeInteger(i.quantity) || i.quantity <= 0) fail("line item quantity must be a positive integer");
      if (!/^\d{1,78}$/.test(i.unitPrice)) fail("line item price must be a non-negative integer");
    }
    if (b.amount === undefined || invoiceTotal(inv.items) !== BigInt(b.amount)) fail("invoice amount must equal the sum of its line items");
  } else if (b.invoice) fail("only invoices carry invoice details");
}

export async function signRequest(body: RequestBody, spendingPrivateKey: Hex): Promise<SignedRequest> {
  const normalized: RequestBody = { ...body, id: body.id.toLowerCase() as Hex, to: body.to.toLowerCase() as Hex, asset: body.asset === "native" ? "native" : getAddress(body.asset) };
  validateRequestBody(normalized);
  const account = privateKeyToAccount(spendingPrivateKey);
  const expected = publicKeyToAddress(bytesToHex(secp256k1.Point.fromBytes(hexToBytes(parseMetaAddress(normalized.to).spendingPublicKey)).toBytes(false)));
  if (account.address !== expected) throw new Error("Spending key does not match the request's meta-address");
  const sig = await account.signMessage({ message: { raw: requestDigest(normalized) } });
  return { ...normalized, sig };
}

/** True only if the signature was produced by the spending key inside `to`. */
export async function verifyRequest(r: SignedRequest): Promise<boolean> {
  try {
    validateRequestBody(r);
    const { sig, ...body } = r;
    const signer = await recoverMessageAddress({ message: { raw: requestDigest(body) }, signature: sig });
    const spending = parseMetaAddress(r.to).spendingPublicKey;
    const expected = publicKeyToAddress(bytesToHex(secp256k1.Point.fromBytes(hexToBytes(spending)).toBytes(false)));
    return signer === expected;
  } catch {
    return false;
  }
}

export function encodeRequest(r: SignedRequest): string {
  return b64url(enc.encode(JSON.stringify({ ...JSON.parse(canonicalRequest(r)), sig: r.sig })));
}

export function decodeRequest(encoded: string): SignedRequest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(dec.decode(unb64url(encoded.trim())));
  } catch {
    throw new Error("This payment request link is corrupted.");
  }
  const r = parsed as SignedRequest;
  if (!r || typeof r !== "object" || !isHex(r.sig) || size(r.sig) !== 65) throw new Error("This payment request is not signed.");
  validateRequestBody(r);
  return r;
}

export function requestMeta(r: RequestBody): MetaAddress {
  const { spendingPublicKey, viewingPublicKey } = parseMetaAddress(r.to);
  return { spendingPublicKey, viewingPublicKey };
}

export function requestMetaHex(meta: MetaAddress): Hex {
  return encodeMetaAddress(meta);
}

/** Recipient side: does a payment (its shared secret + announced tag) settle request `id`? */
export function paymentMatchesRequest(payment: { sharedSecretHash: Hex; invoiceTag?: Hex }, id: Hex): boolean {
  return !!payment.invoiceTag && payment.invoiceTag.toLowerCase() === invoiceTag(payment.sharedSecretHash, id).toLowerCase();
}

export type RequestStatus = "open" | "partial" | "paid" | "overpaid" | "expired" | "cancelled";

export function requestStatus(args: { amount?: bigint; paid: bigint; expiresAt?: number; cancelled?: boolean; now?: number }): RequestStatus {
  const now = args.now ?? Math.floor(Date.now() / 1000);
  if (args.cancelled) return "cancelled";
  if (args.amount === undefined) return args.paid > 0n ? "paid" : args.expiresAt && now > args.expiresAt ? "expired" : "open";
  if (args.paid > args.amount) return "overpaid";
  if (args.paid === args.amount) return "paid";
  if (args.expiresAt && now > args.expiresAt) return "expired";
  return args.paid > 0n ? "partial" : "open";
}
