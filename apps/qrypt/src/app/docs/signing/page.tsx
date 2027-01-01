import type { Metadata } from "next";
import { Example } from "@/components/docs/code";

export const metadata: Metadata = { title: "Signing" };

export default function Page() {
  return (
    <>
      <h1>Signing</h1>
      <p>Signing takes a private key and some bytes, and returns a signature. Mind the argument order: this SDK takes the <strong>key first</strong>, while the underlying noble library takes the message first.</p>
      <h2>Which bytes to sign</h2>
      <p>The Lab offers two choices under “Bytes to sign”. The signer and the verifier must pick the same one.</p>
      <ul>
        <li><strong>SHA-256 digest</strong> (default): hash the message and sign the 32-byte result. It works for any length and with both X Layer precompiles.</li>
        <li><strong>Raw message</strong>: sign the message itself. For SLH-DSA, this works only if the message is exactly 32 bytes.</li>
      </ul>
      <p>Text is always converted to bytes as UTF-8. Nothing is trimmed or normalised, so a trailing space or a different line ending is a different message.</p>
      <h2>ML-DSA-65</h2>
      <Example file="ml-dsa.mjs" />
      <h2>SLH-DSA-SHA2-128s</h2>
      <Example file="slh-dsa.mjs" />
      <h2>Prevent replay</h2>
      <p>A valid signature stays valid forever. If it authorises something, put a nonce or expiry, the chain ID and the contract address in the signed message. The <code>PqGate</code> example on the Solidity page shows how.</p>
    </>
  );
}
