import type { Metadata } from "next";
import Link from "next/link";
import { Code, Example } from "@/components/docs/code";

export const metadata: Metadata = { title: "Getting started" };

export default function Page() {
  return (
    <>
      <h1>Getting started</h1>
      <p>Sign and verify your first post-quantum message in Node.js, then check it on X Layer Testnet. You need Node.js 20.19 or later and Git.</p>
      <h2>1. Install the SDK</h2>
      <p>QRYPT uses <code>xlayer-pqc</code>, the official X Layer SDK. It is not published to npm, so install it from a checkout:</p>
      <Code title="Terminal">{`git clone https://github.com/okx/xlayer-sdk.git
mkdir my-app && cd my-app
npm init -y && npm pkg set type=module
npm install ../xlayer-sdk/pqc/js viem`}</Code>
      <p>QRYPT itself was built and tested with commit <code>3116195</code>.</p>
      <h2>2. Sign and verify</h2>
      <p>Save this as <code>ml-dsa.mjs</code> and run <code>node ml-dsa.mjs</code>.</p>
      <Example file="ml-dsa.mjs" />
      <h2>3. Ask X Layer Testnet</h2>
      <p>This sends the signature to the verifier built into the network. It needs no account and no gas.</p>
      <Example file="verify-on-testnet.mjs" />
      <h2>Is there an HTTP API?</h2>
      <p>No, on purpose. An API that signs for you would have to receive your private key. Everything in QRYPT runs in the browser, and the only service it calls is the public X Layer RPC endpoint. To try that call interactively, use <Link href="/xlayer/verify">read-only verification</Link>.</p>
      <h2>Next steps</h2>
      <ul>
        <li><Link href="/docs/algorithms">Choose an algorithm</Link></li>
        <li><Link href="/docs/contract">Verify signatures in your own contract</Link></li>
        <li><Link href="/security">Read the limitations</Link> before relying on any of this</li>
      </ul>
    </>
  );
}
