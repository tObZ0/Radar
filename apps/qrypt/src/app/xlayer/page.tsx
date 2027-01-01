import type { Metadata } from "next";
import Link from "next/link";
import { ToolHeader } from "@/components/lab/controls";
import { Button } from "@/components/ui/button";
import { NetworkStatus } from "@/components/xlayer/network-status";

export const metadata: Metadata = { title: "X Layer" };

const kinds = [
  ["Local check", "In your browser", "No", "Free", "The signature is valid."],
  ["Read-only verification", "On a testnet node", "No", "Free", "X Layer’s verifier agrees, right now."],
  ["Recorded verification", "In a testnet transaction", "Yes", "Test OKB", "X Layer verified it, with a permanent public event."],
  ["Wallet signature", "In your wallet", "Yes", "Varies", "An ordinary ECDSA approval. Not post-quantum."],
];

export default function XLayerPage() {
  return (
    <>
      <ToolHeader title="Post-quantum verification on X Layer">
        X Layer has verifiers for ML-DSA-65 and SLH-DSA-SHA2-128s built into the network, as precompiled contracts. QRYPT lets you use them in two ways.
      </ToolHeader>
      <div className="mb-10 flex flex-wrap gap-3">
        <Button asChild><Link href="/xlayer/verify">Verify read-only</Link></Button>
        <Button asChild variant="secondary"><Link href="/xlayer/record">Record a verification</Link></Button>
      </div>
      <NetworkStatus />
      <section className="mt-12">
        <h2 className="text-xl font-semibold">Four things that are easy to confuse</h2>
        <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Comparison of verification types">
          <table className="w-full min-w-[42rem] text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-border">{["", "Where it happens", "Wallet", "Cost", "What it tells you"].map((h) => <th key={h} className="py-2.5 pr-4 font-medium">{h || <span className="sr-only">Type</span>}</th>)}</tr>
            </thead>
            <tbody>
              {kinds.map(([name, ...cells]) => (
                <tr key={name} className="border-b border-border last:border-0">
                  <th scope="row" className="py-3 pr-4 align-top font-medium">{name}</th>
                  {cells.map((c, i) => <td key={i} className="py-3 pr-4 align-top text-muted">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
