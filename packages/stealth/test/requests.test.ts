import { describe, expect, it } from "vitest";
import type { Hex } from "viem";
import {
  decodeRequest,
  encodeMetaAddress,
  encodeRequest,
  generateStealthAddress,
  invoiceTag,
  invoiceTotal,
  keysFromPrivateKeys,
  matchAnnouncement,
  metaAddressOf,
  newRequestId,
  paymentMatchesRequest,
  randomPrivateKey,
  requestStatus,
  signRequest,
  verifyRequest,
  type RequestBody,
} from "../src";

const merchant = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
const to = encodeMetaAddress(metaAddressOf(merchant));
const now = 1_790_000_000;

const request = (over: Partial<RequestBody> = {}): RequestBody => ({ v: 1, kind: "request", id: newRequestId(), chainId: 99901, to, asset: "native", amount: "1500000000000000000", memo: "Design work — April ✦", createdAt: now, expiresAt: now + 86400, ...over });

const invoice = (): RequestBody => {
  const items = [
    { description: "Brand identity", quantity: 1, unitPrice: "1200000000" },
    { description: "Revisions", quantity: 3, unitPrice: "100000000" },
  ];
  return { ...request({ kind: "invoice", asset: "0x5555555555555555555555555555555555555555", amount: invoiceTotal(items).toString() }), invoice: { number: "INV-0007", merchant: "Studio Noir", customer: "Acme", items, dueAt: now + 7 * 86400, notes: "Thank you." } };
};

describe("payment requests", () => {
  it("sign → encode → decode → verify round-trip (incl. unicode)", async () => {
    const signed = await signRequest(request(), merchant.spendingPrivateKey);
    const decoded = decodeRequest(encodeRequest(signed));
    expect(decoded).toEqual(signed);
    expect(await verifyRequest(decoded)).toBe(true);
    expect(encodeRequest(signed)).toMatch(/^[A-Za-z0-9_-]+$/); // URL-safe
  });

  it("invoices verify and their amount is the sum of line items", async () => {
    const signed = await signRequest(invoice(), merchant.spendingPrivateKey);
    expect(signed.amount).toBe("1500000000");
    expect(await verifyRequest(decodeRequest(encodeRequest(signed)))).toBe(true);
  });

  it("detects tampering with amount, asset, memo, items or recipient", async () => {
    const signed = await signRequest(invoice(), merchant.spendingPrivateKey);
    expect(await verifyRequest({ ...signed, memo: "changed" })).toBe(false);
    expect(await verifyRequest({ ...signed, asset: "native" })).toBe(false);
    const items = signed.invoice!.items.map((i, n) => (n === 0 ? { ...i, unitPrice: "1" } : i));
    expect(await verifyRequest({ ...signed, invoice: { ...signed.invoice!, items }, amount: invoiceTotal(items).toString() })).toBe(false);
    const attacker = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
    expect(await verifyRequest({ ...signed, to: encodeMetaAddress(metaAddressOf(attacker)) })).toBe(false);
  });

  it("refuses to sign for someone else's identity, and rejects invalid bodies", async () => {
    const other = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
    await expect(signRequest(request(), other.spendingPrivateKey)).rejects.toThrow(/does not match/);
    await expect(signRequest(request({ amount: "0" }), merchant.spendingPrivateKey)).rejects.toThrow(/positive/);
    await expect(signRequest(request({ expiresAt: now - 1 }), merchant.spendingPrivateKey)).rejects.toThrow(/expiry/);
    const bad = invoice();
    await expect(signRequest({ ...bad, amount: "1" }, merchant.spendingPrivateKey)).rejects.toThrow(/sum of its line items/);
    expect(() => decodeRequest("not-base64!!")).toThrow(/corrupted/);
  });

  it("open requests (no amount) are allowed", async () => {
    const signed = await signRequest(request({ amount: undefined }), merchant.spendingPrivateKey);
    expect(await verifyRequest(decodeRequest(encodeRequest(signed)))).toBe(true);
  });

  it("payments settle a request only through the private tag", () => {
    const id = newRequestId();
    const g = generateStealthAddress(metaAddressOf(merchant));
    const tag = invoiceTag(g.sharedSecretHash, id);
    const h = matchAnnouncement(g, merchant)!;
    expect(paymentMatchesRequest({ sharedSecretHash: h, invoiceTag: tag }, id)).toBe(true);
    expect(paymentMatchesRequest({ sharedSecretHash: h, invoiceTag: tag }, newRequestId())).toBe(false);
    expect(paymentMatchesRequest({ sharedSecretHash: h }, id)).toBe(false);
    expect(paymentMatchesRequest({ sharedSecretHash: `0x${"00".repeat(32)}` as Hex, invoiceTag: tag }, id)).toBe(false);
  });

  it("computes statuses", () => {
    expect(requestStatus({ amount: 10n, paid: 0n, now })).toBe("open");
    expect(requestStatus({ amount: 10n, paid: 4n, now })).toBe("partial");
    expect(requestStatus({ amount: 10n, paid: 10n, now })).toBe("paid");
    expect(requestStatus({ amount: 10n, paid: 11n, now })).toBe("overpaid");
    expect(requestStatus({ amount: 10n, paid: 4n, expiresAt: now - 1, now })).toBe("expired");
    expect(requestStatus({ amount: 10n, paid: 10n, expiresAt: now - 1, now })).toBe("paid");
    expect(requestStatus({ paid: 0n, now })).toBe("open");
    expect(requestStatus({ paid: 3n, now })).toBe("paid");
    expect(requestStatus({ amount: 10n, paid: 0n, cancelled: true, now })).toBe("cancelled");
  });
});
