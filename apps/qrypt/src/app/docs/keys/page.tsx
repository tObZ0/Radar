import type { Metadata } from "next";
import Link from "next/link";
import { Code, Scroll } from "@/components/docs/code";

export const metadata: Metadata = { title: "Keys" };

export default function Page() {
  return (
    <>
      <h1>Keys</h1>
      <p>A key pair is a private key that signs and a public key that verifies. In the SDK, both are plain <code>Uint8Array</code> values.</p>
      <h2>Generate</h2>
      <Code title="JavaScript">{`import { generate } from "xlayer-pqc/ml-dsa"; // or "xlayer-pqc/slh-dsa"

const { publicKey, secretKey } = generate();`}</Code>
      <p>The seed comes from <code>crypto.getRandomValues</code>, the platform’s secure random generator.</p>
      <h2>Restore from a seed</h2>
      <p>A key pair can be rebuilt from a seed, which is much smaller to back up. The seed is as secret as the private key.</p>
      <Code title="JavaScript">{`import { keygenFromSeed } from "xlayer-pqc/ml-dsa";

const { publicKey, secretKey } = keygenFromSeed(seed); // 32 bytes for ML-DSA, 48 for SLH-DSA`}</Code>
      <p>The Security Lab exports full private keys, not seeds.</p>
      <h2>What the bytes contain</h2>
      <Scroll label="Key layouts">
        <table>
          <thead><tr><th>Value</th><th>Size</th><th>Layout</th></tr></thead>
          <tbody>
            <tr><td>ML-DSA-65 public key</td><td>1,952</td><td><code>rho ‖ t1</code></td></tr>
            <tr><td>ML-DSA-65 private key</td><td>4,032</td><td><code>rho ‖ K ‖ tr ‖ s1 ‖ s2 ‖ t0</code></td></tr>
            <tr><td>SLH-DSA-SHA2-128s public key</td><td>32</td><td><code>pk_seed ‖ pk_root</code></td></tr>
            <tr><td>SLH-DSA-SHA2-128s private key</td><td>64</td><td><code>sk_seed ‖ sk_prf ‖ pk_seed ‖ pk_root</code></td></tr>
          </tbody>
        </table>
      </Scroll>
      <p>These are the standard FIPS encodings, so raw keys can move between QRYPT and other libraries. To move them as files, see <Link href="/docs/formats">File formats</Link>.</p>
      <h2>Checking an imported key</h2>
      <p><code>getPublicKey(secretKey)</code> recomputes the public key and throws if the private key is damaged. The Lab does this for every import.</p>
    </>
  );
}
