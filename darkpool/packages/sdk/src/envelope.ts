import type { Address, Hex } from "viem";
import {
  fromB64, openJson, ORDER_PAD, orderInfo, randomBytes, sealJson, STATUS_PAD, statusInfo, toB64, toHex, fromHex,
  type RawKeyPair,
} from "@darkpool/crypto";
import { orderFromWire, orderToWire, type Order, type WireOrder } from "./order";

/** What the intake API stores: opaque to everyone but the matcher. */
export interface OrderEnvelope {
  v: 1;
  handle: string; // random 128-bit hex; the order's only public reference before settlement
  enc: string; // base64 HPKE encapsulated key
  ct: string; // base64 ciphertext (fixed length)
}

/** Plaintext inside an order envelope (padded to ORDER_PAD before encryption). */
export interface OrderPlaintext {
  v: 1;
  kind: "order";
  chainId: number;
  settlement: Address;
  order: WireOrder;
  signature: Hex;
  viewKey: Hex; // X25519 public key: status updates are encrypted to it
  submittedAt: number; // client clock, informational only
}

export function newHandle(): string {
  return toHex(randomBytes(16)).slice(2);
}

const handleAad = (h: string) => new TextEncoder().encode(`handle:${h}`);

export async function sealOrder(args: {
  matcherKey: Uint8Array; // from MatcherRegistry.current().encryptionKey (never from the API)
  chainId: number;
  settlement: Address;
  order: Order;
  signature: Hex;
  viewKey: Uint8Array;
  handle?: string;
}): Promise<OrderEnvelope> {
  const handle = args.handle ?? newHandle();
  const pt: OrderPlaintext = {
    v: 1, kind: "order", chainId: args.chainId, settlement: args.settlement, order: orderToWire(args.order),
    signature: args.signature, viewKey: toHex(args.viewKey), submittedAt: Date.now(),
  };
  const s = await sealJson(args.matcherKey, pt, { info: orderInfo(args.chainId, args.settlement), aad: handleAad(handle), padTo: ORDER_PAD });
  return { v: 1, handle, enc: toB64(s.enc), ct: toB64(s.ct) };
}

/**
 * Off-chain cancel request, sealed to the matcher exactly like an order (same size, same endpoint),
 * so an observer of the intake API cannot distinguish cancels from new orders.
 * The on-chain `cancel(bytes32[])` remains the authoritative, trustless path.
 */
export interface CancelPlaintext {
  v: 1;
  kind: "cancel";
  chainId: number;
  settlement: Address;
  maker: Address;
  orderHash: Hex;
  signature: Hex; // EIP-712 CancelRequest signed by maker
  submittedAt: number;
}

export const CANCEL_TYPES = { CancelRequest: [{ name: "orderHash", type: "bytes32" }] } as const;

export function cancelTypedData(orderHash: Hex, chainId: number, settlement: Address) {
  return {
    domain: { name: "DARKPOOL", version: "1", chainId, verifyingContract: settlement },
    types: CANCEL_TYPES,
    primaryType: "CancelRequest" as const,
    message: { orderHash },
  };
}

export async function sealCancel(args: {
  matcherKey: Uint8Array; chainId: number; settlement: Address; maker: Address; orderHash: Hex; signature: Hex;
}): Promise<OrderEnvelope> {
  const handle = newHandle();
  const pt: CancelPlaintext = {
    v: 1, kind: "cancel", chainId: args.chainId, settlement: args.settlement, maker: args.maker,
    orderHash: args.orderHash, signature: args.signature, submittedAt: Date.now(),
  };
  const s = await sealJson(args.matcherKey, pt, { info: orderInfo(args.chainId, args.settlement), aad: handleAad(handle), padTo: ORDER_PAD });
  return { v: 1, handle, enc: toB64(s.enc), ct: toB64(s.ct) };
}

export type OpenedEnvelope =
  | { kind: "order"; plaintext: OrderPlaintext; order: Order; viewKey: Uint8Array }
  | { kind: "cancel"; plaintext: CancelPlaintext };

/** Matcher-side: decrypt any envelope and validate its structure. */
export async function openEnvelope(matcher: RawKeyPair, env: OrderEnvelope, chainId: number, settlement: Address): Promise<OpenedEnvelope> {
  const pt = await openJson<OrderPlaintext | CancelPlaintext>(matcher, { enc: fromB64(env.enc), ct: fromB64(env.ct) }, {
    info: orderInfo(chainId, settlement),
    aad: handleAad(env.handle),
  });
  if (pt.v !== 1 || pt.chainId !== chainId || String(pt.settlement).toLowerCase() !== settlement.toLowerCase()) {
    throw new Error("envelope bound to a different deployment");
  }
  if (pt.kind === "cancel") {
    if (!/^0x[0-9a-fA-F]{64}$/.test(pt.orderHash) || !/^0x[0-9a-fA-F]{40}$/.test(pt.maker)) throw new Error("invalid cancel");
    return { kind: "cancel", plaintext: pt };
  }
  if (pt.kind !== "order") throw new Error("unknown envelope kind");
  return { kind: "order", ...(await decodeOrderPlaintext(pt)) };
}

export async function openOrder(
  matcher: RawKeyPair,
  env: OrderEnvelope,
  chainId: number,
  settlement: Address,
): Promise<{ plaintext: OrderPlaintext; order: Order; viewKey: Uint8Array }> {
  const o = await openEnvelope(matcher, env, chainId, settlement);
  if (o.kind !== "order") throw new Error("not an order envelope");
  return o;
}

async function decodeOrderPlaintext(pt: OrderPlaintext): Promise<{ plaintext: OrderPlaintext; order: Order; viewKey: Uint8Array }> {
  const viewKey = fromHex(pt.viewKey);
  if (viewKey.length !== 32) throw new Error("invalid view key");
  if (typeof pt.signature !== "string" || !/^0x([0-9a-fA-F]{2}){1,1024}$/.test(pt.signature)) throw new Error("invalid signature encoding");
  return { plaintext: pt, order: orderFromWire(pt.order as unknown as Record<string, unknown>), viewKey };
}

// ── status updates (matcher → user, encrypted to the user's view key) ──

export type OrderState = "received" | "rejected" | "open" | "partially_filled" | "filled" | "expired" | "cancelled";

export interface OrderStatus {
  v: 1;
  handle: string;
  orderHash: Hex;
  state: OrderState;
  reason?: string;
  sold: string; // cumulative sellFilled (decimal)
  received: string; // cumulative net buy-token received (decimal)
  lastBatchId?: string;
  lastTxHash?: Hex;
  lastPriceX18?: string;
  updatedAt: number;
  /** Matcher's signature over keccak(handle, orderHash, receivedAt): proof of receipt. */
  receipt?: { receivedAt: number; signature: Hex };
}

export interface SealedStatus {
  v: 1;
  handle: string;
  seq: number;
  enc: string;
  ct: string;
}

export async function sealStatus(viewKey: Uint8Array, s: OrderStatus, seq: number, chainId: number, settlement: Address): Promise<SealedStatus> {
  const sealed = await sealJson(viewKey, s, { info: statusInfo(chainId, settlement), aad: handleAad(s.handle), padTo: STATUS_PAD });
  return { v: 1, handle: s.handle, seq, enc: toB64(sealed.enc), ct: toB64(sealed.ct) };
}

export async function openStatus(view: RawKeyPair, s: SealedStatus, chainId: number, settlement: Address): Promise<OrderStatus> {
  const st = await openJson<OrderStatus>(view, { enc: fromB64(s.enc), ct: fromB64(s.ct) }, {
    info: statusInfo(chainId, settlement),
    aad: handleAad(s.handle),
  });
  if (st.handle !== s.handle) throw new Error("status handle mismatch");
  return st;
}
