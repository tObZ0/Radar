import type { Metadata } from "next";
import { PageHeader, Section } from "@/components/ui";

export const metadata: Metadata = { title: "FAQ" };

const FAQ: [string, string][] = [
  ["What is Qseal?", "A launchpad on Solana that creates coins on Pump.fun, paired with WBTC, and seals each one with a hash-based signature generated in your browser. The seal's fingerprint is recorded on-chain in the launch transaction."],
  ["Does a Qseal make my coin quantum-proof?", "No. The coin lives on Solana, which uses Ed25519 signatures. The Qseal is a separate provenance record: it proves who committed to the coin's metadata, and that proof relies only on SHA-256, which quantum computers do not meaningfully break."],
  ["Why WBTC?", "Qseal is built around Bitcoin's post-quantum narrative. Pairing with Wrapped BTC keeps every launch tied to Bitcoin. The pair is locked to WBTC in v1 and is part of what the seal commits to."],
  ["Is my seal's secret key stored anywhere?", "No. It is generated in your browser, used to sign once, and overwritten immediately. A Winternitz key must never sign twice, so there is nothing to keep. The public certificate is what you save."],
  ["What does the server see?", "Only public data: your coin's name, ticker, description, image and links (sent to IPFS) and your wallet and mint addresses (sent to the transaction builder). No private keys leave the browser."],
  ["How do I verify a seal?", "Download the certificate after launch and paste it into the verifier on the How it works page. Then compare its fingerprint with the memo in the coin's creation transaction on Solscan."],
  ["What does launching cost?", "Pump.fun's coin creation fee, Solana network fees, a small priority fee, and any initial dev buy you choose. Qseal adds no fee in v1."],
  ["What is $QSEAL?", "The platform token for Qseal, with holder rewards enabled. Its contract address and market data are on the $QSEAL page. Only trust the address shown there."],
  ["Which wallets work?", "Phantom, Solflare, Backpack and other Solana wallets that support the Wallet Standard."],
  ["I changed the description after sealing. What happens?", "The seal no longer matches, so the Launch button is disabled until you generate a new Qseal. This is deliberate: the seal must describe exactly what launches."],
];

export default function FaqPage() {
  return (
    <>
      <PageHeader eyebrow="FAQ" title="Questions" />
      <Section>
        <div className="divide-y divide-line rounded-2xl border border-line bg-panel">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group p-5 transition-colors open:bg-panel-2/60 sm:p-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {q}
                <span className="text-xl leading-none text-muted transition duration-300 group-open:rotate-45 group-open:text-btc">+</span>
              </summary>
              <p className="line-in mt-3 text-muted">{a}</p>
            </details>
          ))}
        </div>
      </Section>
    </>
  );
}
