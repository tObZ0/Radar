import type { Metadata } from "next";
import Link from "next/link";
import { Example, Scroll } from "@/components/docs/code";
import { ALGORITHMS } from "@/lib/pqc/algorithms";
import { FAUCET_URL } from "@/lib/xlayer/chains";

export const metadata: Metadata = { title: "X Layer integration" };

export default function Page() {
  const ml = ALGORITHMS["ML-DSA-65"];
  const slh = ALGORITHMS["SLH-DSA-SHA2-128s"];
  return (
    <>
      <h1>X Layer integration</h1>
      <p>X Layer Testnet verifies both algorithms through precompiles: fixed addresses whose logic is built into the node software. Wallets and accounts are unchanged, and transactions are still signed with ECDSA.</p>
      <h2>Network</h2>
      <Scroll label="Network settings">
        <table>
          <tbody>
            <tr><th scope="row">Network</th><td>X Layer Testnet</td></tr>
            <tr><th scope="row">Chain ID</th><td><code>1952</code> (<code>0x7a0</code>)</td></tr>
            <tr><th scope="row">RPC</th><td><code>https://testrpc.xlayer.tech/terigon</code></td></tr>
            <tr><th scope="row">Alternative RPC</th><td><code>https://xlayertestrpc.okx.com/terigon</code></td></tr>
            <tr><th scope="row">Gas token</th><td>OKB (test OKB, no value), from the <a href={FAUCET_URL} target="_blank" rel="noreferrer">official faucet</a></td></tr>
          </tbody>
        </table>
      </Scroll>
      <h2>Precompiles</h2>
      <Scroll label="Precompile reference">
        <table>
          <thead><tr><td><span className="sr-only">Property</span></td><th>ML-DSA-65</th><th>SLH-DSA-SHA2-128s</th></tr></thead>
          <tbody>
            <tr><th scope="row">Address</th><td><code>{ml.precompile}</code></td><td><code>{slh.precompile}</code></td></tr>
            <tr><th scope="row">Input</th><td><code>{ml.precompileLayout}</code></td><td><code>{slh.precompileLayout}</code></td></tr>
            <tr><th scope="row">Message</th><td>Any length</td><td>Exactly 32 bytes</td></tr>
            <tr><th scope="row">Input size</th><td>5,261 bytes + message</td><td>7,920 bytes</td></tr>
            <tr><th scope="row">Gas</th><td>9,000 + 6 per 32-byte word</td><td>30,000</td></tr>
          </tbody>
        </table>
      </Scroll>
      <ul>
        <li>The input is <strong>packed bytes, not ABI-encoded</strong>, and the two precompiles order the fields differently.</li>
        <li>The output is a 32-byte word: <code>1</code> for valid, <code>0</code> for invalid. Malformed input also gives <code>0</code>.</li>
        <li><strong>An empty result means there is no precompile</strong> at that address. Do not read it as a verdict.</li>
        <li>OKX describes these gas costs as not final. A transaction also pays for its data. Testnet estimated about 235,000 gas in total for a direct ML-DSA-65 call and 341,000 for SLH-DSA-SHA2-128s.</li>
      </ul>
      <h2>Read-only call</h2>
      <Example file="verify-on-testnet.mjs" />
      <h2>Mainnet</h2>
      <p>OKX’s <a href="https://www.okx.com/en-us/learn/x-layer-post-quantum-verifiable" target="_blank" rel="noreferrer">announcement of 14 December 2026</a> says the release is testnet only. When we tested on 1 January 2027, the same addresses on mainnet accepted valid signatures and rejected altered ones. Because the two disagree, QRYPT treats mainnet as <strong>unverified</strong> and does not use it. The <Link href="/xlayer">status page</Link> shows a live check.</p>
    </>
  );
}
