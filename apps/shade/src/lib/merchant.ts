import { paymentMatchesRequest, requestStatus, type RequestStatus, type SignedRequest } from "@shade/stealth";
import type { OwnedPayment } from "./scan/scanner";

/** A request or invoice as stored (encrypted) by the merchant. */
export interface StoredRequest {
  signed: SignedRequest;
  link: string;
  cancelled?: boolean;
}

export interface RequestTracking {
  payments: OwnedPayment[];
  paid: bigint;
  status: RequestStatus;
}

/**
 * Match scanned payments to a request through its private tag, counting only payments in the
 * requested asset (a tagged payment in a different asset is listed but not counted).
 */
export function trackRequest(r: StoredRequest, payments: OwnedPayment[], now = Math.floor(Date.now() / 1000)): RequestTracking {
  const matched = payments.filter((p) => paymentMatchesRequest({ sharedSecretHash: p.sharedSecretHash, invoiceTag: p.decoded.invoiceTag }, r.signed.id));
  const sameAsset = matched.filter((p) =>
    r.signed.asset === "native" ? p.decoded.kind === "native" : p.decoded.kind === "erc20" && p.decoded.token?.toLowerCase() === r.signed.asset.toLowerCase(),
  );
  const paid = sameAsset.reduce((a, p) => a + (p.decoded.amount ?? 0n), 0n);
  return {
    payments: matched,
    paid,
    status: requestStatus({ amount: r.signed.amount ? BigInt(r.signed.amount) : undefined, paid, expiresAt: r.signed.expiresAt, cancelled: r.cancelled, now }),
  };
}

export function nextInvoiceNumber(existing: StoredRequest[]): string {
  const max = existing.reduce((m, r) => {
    const n = Number(r.signed.invoice?.number.match(/(\d+)$/)?.[1] ?? 0);
    return Math.max(m, n);
  }, 0);
  return `INV-${String(max + 1).padStart(4, "0")}`;
}
