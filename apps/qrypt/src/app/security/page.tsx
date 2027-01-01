import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Security and limitations" };

export default function SecurityPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 lg:pt-14">
      <article className="prose-docs">
        <h1>Security and limitations</h1>
        <p><strong>QRYPT has not been independently audited.</strong> Use it to learn, test and prototype. Do not use it to protect anything valuable.</p>

        <h2>What happens to your private keys</h2>
        <ul>
          <li>They are generated and used in your browser, inside a Web Worker. QRYPT has no server that could receive them.</li>
          <li>They are kept only in this tab’s memory. Reloading or closing the tab erases them.</li>
          <li>They are never written to local storage, cookies, logs or analytics. QRYPT has no analytics.</li>
          <li>They leave the tab only when you copy or download them. Downloads are not encrypted.</li>
          <li>The browser is instructed to block the page from connecting anywhere except this site and the X Layer RPC endpoints, and to block the signing worker from connecting anywhere at all.</li>
        </ul>

        <h2>What is stored and sent</h2>
        <ul>
          <li>Your browser’s local storage holds the address of a verifier contract you deployed and which wallet you last connected. Neither is secret.</li>
          <li>Opening the <Link href="/xlayer">X Layer status page</Link> sends test signatures to the RPC endpoints. Verifying on testnet sends your public key, signature and signed bytes. The RPC operator can see these, and your IP address.</li>
          <li>Recording a verification publishes the same data permanently on a public blockchain.</li>
        </ul>

        <h2>What QRYPT cannot protect you from</h2>
        <ul>
          <li>Malware, a compromised browser or a malicious browser extension. Any of these can read keys on your screen or in memory.</li>
          <li>A compromised copy of this website. For anything serious, run the SDK yourself from source you have checked.</li>
          <li>Leftover copies in memory. QRYPT overwrites keys when it is done with them, but JavaScript cannot guarantee that no copy remains.</li>
          <li>Timing side channels. The JavaScript cryptography library does not promise constant-time execution.</li>
        </ul>

        <h2>What QRYPT is not</h2>
        <ul>
          <li>It is not a wallet. Its keys have no address and hold no funds.</li>
          <li>It does not make your existing wallet or account resistant to quantum attacks. X Layer accounts still sign transactions with ECDSA.</li>
          <li>It does not prove who owns a key. It proves only that a key signed a message.</li>
          <li>It does not depend on the QRYPT community token, which is a separate project. No tool requires it or checks for it.</li>
        </ul>

        <h2>Cryptography</h2>
        <p>QRYPT contains no cryptographic algorithms of its own. It uses the official <a href="https://github.com/okx/xlayer-sdk/tree/main/pqc" target="_blank" rel="noreferrer">X Layer PQC SDK</a>, which is built on <a href="https://github.com/paulmillr/noble-post-quantum" target="_blank" rel="noreferrer">noble-post-quantum</a>. Our tests run NIST’s published test vectors for both algorithms.</p>
        <p>OKX notes that <code>libcrux-ml-dsa</code>, the ML-DSA library used on the chain side, is a pre-release that has not been independently audited.</p>
        <p>“Post-quantum” means that no efficient quantum attack is known. It is not a proof that none exists.</p>

        <h2>X Layer</h2>
        <p>Onchain verification is offered on <strong>testnet only</strong>. Testnets can be reset, and the precompile gas costs are not final. Mainnet is checked and displayed but not used, as explained in <Link href="/docs/x-layer">X Layer integration</Link>.</p>
      </article>
    </div>
  );
}
