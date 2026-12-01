import type { Metadata } from "next";
import { OrderForm } from "@/components/trade/order-form";
import { MyOrders } from "@/components/trade/my-orders";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Private order" };

const FLOW = [
  ["Sign", "Your wallet signs the order as EIP-712 typed data. The signature authorises only this order, at your limit, until your expiry."],
  ["Encrypt", "The browser reads the matcher's public key from the on-chain registry and seals the order with HPKE (X25519, ChaCha20-Poly1305), padded to a fixed 2 KB."],
  ["Submit", "The ciphertext goes to the intake API under a random handle. No wallet sign-in is needed, so the API cannot link the order to your address."],
  ["Match", "The matcher decrypts, verifies the signature and your vault balance, and includes the order in the next one-second batch auction."],
  ["Settle", "If it crosses, a relayer submits the matcher-signed batch. The contract re-verifies everything and moves balances atomically. Otherwise nothing is published."],
];

export default function OrderPage() {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Private order submission" title="Place a sealed limit order">
        Configure size, limit, expiry and execution preferences. Everything below is enforced either by the settlement contract or, where noted, by the matcher.
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-6">
          <ol className="relative space-y-0 overflow-hidden rounded-xl border border-line bg-panel">
            {FLOW.map(([t, b], i) => (
              <li key={t} className="flex gap-4 border-b border-line px-5 py-4 last:border-b-0">
                <span className="num grid size-7 shrink-0 place-items-center rounded-full border border-accent-line bg-accent-soft text-xs text-accent-strong">{i + 1}</span>
                <div>
                  <div className="text-sm font-medium">{t}</div>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">{b}</p>
                </div>
              </li>
            ))}
          </ol>
          <MyOrders title="Your open orders" filter="open" />
        </div>
        <OrderForm detailed />
      </div>
    </div>
  );
}
