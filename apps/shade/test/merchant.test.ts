import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Address } from "viem";
import { decodeRequest, encodeMetaAddress, encodeRequest, invoiceTotal, keysFromPrivateKeys, metaAddressOf, newRequestId, randomPrivateKey, signRequest, verifyRequest, type StealthKeys } from "@shade/stealth";
import { funded, localChain, startEvm, type LocalEvm } from "@shade/stealth/testing";
import { buildPaymentPlan } from "@/lib/send/plan";
import { executePlan } from "@/lib/send/execute";
import { scanForPayments } from "@/lib/scan/scanner";
import { nextInvoiceNumber, trackRequest, type StoredRequest } from "@/lib/merchant";

let evm: LocalEvm;
let announcer: Address;
let token: Address;
let merchant: StealthKeys;

beforeAll(async () => {
  evm = await startEvm();
  ({ announcer } = await evm.deployCanonical());
  token = await evm.deployToken();
  merchant = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
});
afterAll(async () => evm?.close());

async function payFromLink(link: string, amount: bigint, asset?: Address) {
  // Exactly what the /pay page does: decode, verify, then pay with the request id as invoice id.
  const r = decodeRequest(link.split("#req=")[1]!);
  expect(await verifyRequest(r)).toBe(true);
  const plan = buildPaymentPlan({
    chainId: localChain.id,
    meta: metaAddressOf(merchant),
    asset: asset ? { kind: "erc20", token: asset } : r.asset === "native" ? { kind: "native" } : { kind: "erc20", token: r.asset },
    amount,
    stipend: 10n ** 15n,
    announcer,
    invoiceId: r.id,
  });
  await executePlan({ wallet: evm.wallet, client: evm.client, account: funded, chain: localChain, plan });
}

const scan = () => scanForPayments({ client: evm.client, announcer, startBlock: 0n, keys: merchant, chainId: localChain.id });

describe("invoice tracking end to end", () => {
  it("moves an invoice from open → partial → paid as tagged payments arrive", async () => {
    const items = [
      { description: "Consulting", quantity: 2, unitPrice: "300000000" },
      { description: "Report", quantity: 1, unitPrice: "150000000" },
    ];
    const signed = await signRequest(
      { v: 1, kind: "invoice", id: newRequestId(), chainId: localChain.id, to: encodeMetaAddress(metaAddressOf(merchant)), asset: token, amount: invoiceTotal(items).toString(), createdAt: Math.floor(Date.now() / 1000), invoice: { number: "INV-0001", merchant: "Studio", items } },
      merchant.spendingPrivateKey,
    );
    const record: StoredRequest = { signed, link: `http://x/pay#req=${encodeRequest(signed)}` };
    expect(trackRequest(record, (await scan()).payments).status).toBe("open");

    await payFromLink(record.link, 500_000_000n);
    let t = trackRequest(record, (await scan()).payments);
    expect(t.status).toBe("partial");
    expect(t.paid).toBe(500_000_000n);

    // An untagged payment and a payment to a different request never count.
    const plain = buildPaymentPlan({ chainId: localChain.id, meta: metaAddressOf(merchant), asset: { kind: "erc20", token }, amount: 250_000_000n, stipend: 1n, announcer });
    await executePlan({ wallet: evm.wallet, client: evm.client, account: funded, chain: localChain, plan: plain });
    t = trackRequest(record, (await scan()).payments);
    expect(t.paid).toBe(500_000_000n);

    await payFromLink(record.link, 250_000_000n);
    t = trackRequest(record, (await scan()).payments);
    expect(t.status).toBe("paid");
    expect(t.payments).toHaveLength(2);
  });

  it("lists but does not count a tagged payment in the wrong asset; respects cancel and expiry", async () => {
    const now = Math.floor(Date.now() / 1000);
    const signed = await signRequest(
      { v: 1, kind: "request", id: newRequestId(), chainId: localChain.id, to: encodeMetaAddress(metaAddressOf(merchant)), asset: "native", amount: "1000", createdAt: now, expiresAt: now + 60 },
      merchant.spendingPrivateKey,
    );
    const record: StoredRequest = { signed, link: `http://x/pay#req=${encodeRequest(signed)}` };
    await payFromLink(record.link, 5n, token);
    const payments = (await scan()).payments;
    const t = trackRequest(record, payments);
    expect(t.payments).toHaveLength(1);
    expect(t.paid).toBe(0n);
    expect(trackRequest(record, payments, now + 120).status).toBe("expired");
    expect(trackRequest({ ...record, cancelled: true }, payments).status).toBe("cancelled");
  });

  it("numbers invoices sequentially", () => {
    const mk = (n: string) => ({ signed: { invoice: { number: n } } }) as unknown as StoredRequest;
    expect(nextInvoiceNumber([])).toBe("INV-0001");
    expect(nextInvoiceNumber([mk("INV-0009"), mk("INV-0003")])).toBe("INV-0010");
  });
});
