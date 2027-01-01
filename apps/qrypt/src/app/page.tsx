import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Code } from "@/components/docs/code";
import { LiveProof } from "@/components/home/live-proof";
import { Button } from "@/components/ui/button";
import { ALGORITHMS, ALGORITHM_IDS } from "@/lib/pqc/algorithms";
import { formatBytes } from "@/lib/utils";

const tools = [
  ["Generate keys", "Create, copy and download key pairs in a documented format.", "/lab/keys"],
  ["Sign", "Sign text, hex or Base64 with a key you made or imported.", "/lab/sign"],
  ["Verify", "Paste a message, a key and a signature, and get a clear verdict.", "/lab/verify"],
  ["Playground", "Flip a single bit in a signature and watch it fail.", "/lab/playground"],
] as const;

const snippet = `import { generate, sign, verify } from "xlayer-pqc/ml-dsa";

const { publicKey, secretKey } = generate();
const message = new TextEncoder().encode("hello");

const signature = sign(secretKey, message);
verify(publicKey, message, signature); // true`;

export default function Home() {
  return (
    <>
      <div className="relative overflow-hidden">
        <div aria-hidden="true" className="lattice absolute inset-0" />
        <section className="relative mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-12 px-4 pt-14 pb-20 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:pt-20">
          <div>
            <h1 className="text-[2.6rem] leading-[1.05] font-semibold tracking-tight sm:text-6xl">Making <span className="whitespace-nowrap">Post-Quantum</span> Security Usable.</h1>
            <p className="mt-6 max-w-[48ch] text-lg leading-8 text-muted">
              Large quantum computers could one day forge the signatures we rely on now. QRYPT lets you create, use and check signatures designed to resist them, in your browser and on X Layer Testnet.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/lab/keys">Open Security Lab</Link></Button>
              <Button asChild size="lg" variant="secondary"><Link href="/docs">Explore Documentation</Link></Button>
            </div>
            <p className="mt-6 text-sm text-muted">No account. Private keys stay in your browser.</p>
          </div>
          <LiveProof />
        </section>
      </div>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-3xl font-semibold tracking-tight">A workbench for real signatures</h2>
        <ul className="mt-8 grid border-t border-border sm:grid-cols-2">
          {tools.map(([name, text, href], i) => (
            <li key={href} className={i % 2 === 0 ? "sm:border-r sm:border-border" : ""}>
              <Link href={href} className="group block h-full border-b border-border py-6 transition-colors hover:bg-surface sm:px-6">
                <h3 className="flex items-center gap-2 text-lg font-semibold">{name}<ArrowRight className="size-4 text-violet-text transition-transform group-hover:translate-x-1" aria-hidden="true" /></h3>
                <p className="mt-1.5 max-w-[44ch] leading-7 text-muted">{text}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-3xl font-semibold tracking-tight">Two standards, two bets</h2>
        <p className="mt-3 max-w-[62ch] leading-7 text-muted">Both are NIST standards. They rest on different mathematics, so a breakthrough against one should not affect the other.</p>
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          {ALGORITHM_IDS.map((id) => {
            const a = ALGORITHMS[id];
            return (
              <article key={id} className="rounded-2xl border border-border bg-surface p-6">
                <h3 className="font-mono text-xl font-medium">{id}</h3>
                <p className="mt-1 text-sm text-muted">
                  <a href={a.standardUrl} target="_blank" rel="noreferrer" className="text-ice underline decoration-ice/40 underline-offset-4">{a.standard}</a>, based on {a.formerName}
                </p>
                <p className="mt-4 leading-7 text-muted">{a.summary}</p>
                <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
                  <div><dt className="text-muted">Public key</dt><dd className="mt-0.5 font-mono">{formatBytes(a.publicKeyBytes)}</dd></div>
                  <div><dt className="text-muted">Signature</dt><dd className="mt-0.5 font-mono">{formatBytes(a.signatureBytes)}</dd></div>
                </dl>
              </article>
            );
          })}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight">Checked by X Layer itself</h2>
          <p className="mt-3 leading-7 text-muted">X Layer Testnet has both algorithms built in. Send it a signature from the Lab and the network gives its own answer.</p>
          <Link href="/xlayer" className="mt-5 inline-flex items-center gap-2 font-semibold text-ice underline decoration-ice/40 underline-offset-4">See live network status</Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Link href="/xlayer/verify" className="rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-border-strong">
            <h3 className="text-lg font-semibold">Read-only</h3>
            <p className="mt-2 text-sm leading-6 text-muted">Ask a testnet node for a verdict. Free, no wallet, no transaction.</p>
          </Link>
          <Link href="/xlayer/record" className="rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-border-strong">
            <h3 className="text-lg font-semibold">Recorded</h3>
            <p className="mt-2 text-sm leading-6 text-muted">Send a testnet transaction through a small contract. It fails if the signature is bad and leaves a public event if it is good.</p>
          </Link>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight">Build with the same code</h2>
          <p className="mt-3 leading-7 text-muted">QRYPT runs on the official X Layer SDK. The docs cover keys, signing, verification and Solidity, and our tests run or compile every full example in them.</p>
          <Button asChild variant="secondary" className="mt-6"><Link href="/docs">Start the quick guide</Link></Button>
        </div>
        <div className="min-w-0"><Code title="sign.mjs">{snippet}</Code></div>
      </section>
    </>
  );
}
