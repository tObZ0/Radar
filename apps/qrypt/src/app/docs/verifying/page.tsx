import type { Metadata } from "next";
import Link from "next/link";
import { Code } from "@/components/docs/code";

export const metadata: Metadata = { title: "Verifying" };

export default function Page() {
  return (
    <>
      <h1>Verifying</h1>
      <p>Verification needs the message, the signature and the public key. It uses nothing secret, so anyone can do it.</p>
      <Code title="JavaScript">{`import { verify } from "xlayer-pqc/ml-dsa";

const valid = verify(publicKey, message, signature); // true or false`}</Code>
      <h2>Three outcomes</h2>
      <ul>
        <li><strong>Valid</strong>: the holder of the private key signed exactly these bytes.</li>
        <li><strong>Invalid</strong>: the message, key or signature does not match the others.</li>
        <li><strong>Error</strong>: an input was malformed, so nothing was checked. Never treat this as either of the others. See <Link href="/docs/errors">Error handling</Link>.</li>
      </ul>
      <h2>What “valid” does not tell you</h2>
      <p>It does not say who owns the public key. You need to get the key from a source you trust, or an attacker can simply send you their own key and a perfectly valid signature. A QRYPT signature file includes a public key for convenience, and that alone proves nothing about identity.</p>
      <h2>When a good signature is rejected</h2>
      <ul>
        <li>One side signed the digest and the other checked the raw message.</li>
        <li>The message gained or lost a space, a line break or an invisible character.</li>
        <li>The other library used a context string or a pre-hash mode.</li>
        <li>The SLH-DSA parameter set is not <code>SHA2-128s</code>.</li>
      </ul>
    </>
  );
}
