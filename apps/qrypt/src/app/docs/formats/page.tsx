import type { Metadata } from "next";
import { Code } from "@/components/docs/code";

export const metadata: Metadata = { title: "File formats" };

export default function Page() {
  return (
    <>
      <h1>File formats</h1>
      <p>QRYPT downloads are small JSON files. Every binary value is lowercase hex with a <code>0x</code> prefix. Imports are checked strictly: unknown formats, wrong sizes and damaged keys are rejected.</p>
      <h2>Public key</h2>
      <Code title="qrypt-ml-dsa-65-public.json">{`{
  "format": "qrypt-public-key",
  "version": 1,
  "algorithm": "ML-DSA-65",
  "publicKey": "0x…"
}`}</Code>
      <h2>Private key</h2>
      <p><strong>This file is not encrypted.</strong> Anyone who can open it can sign as you.</p>
      <Code title="qrypt-ml-dsa-65-PRIVATE.json">{`{
  "format": "qrypt-private-key",
  "version": 1,
  "warning": "SECRET AND UNENCRYPTED. Anyone with this file can sign as you.",
  "algorithm": "ML-DSA-65",
  "publicKey": "0x…",
  "secretKey": "0x…"
}`}</Code>
      <h2>Signature</h2>
      <p>The message is left out, so send it separately. <code>payloadMode</code> records whether the digest (<code>sha256</code>) or the message itself (<code>raw</code>) was signed.</p>
      <Code title="qrypt-ml-dsa-65-signature.json">{`{
  "format": "qrypt-signature",
  "version": 1,
  "algorithm": "ML-DSA-65",
  "payloadMode": "sha256",
  "messageSha256": "0x…",
  "publicKey": "0x…",
  "signature": "0x…"
}`}</Code>
      <h2>Raw values</h2>
      <p>You can also paste bare keys and signatures. These forms are accepted:</p>
      <ul>
        <li><strong>Hex</strong>, with or without <code>0x</code>, in either case.</li>
        <li><strong>Base64</strong>, standard or URL-safe, with or without padding.</li>
      </ul>
      <p>The encoding is detected from the characters and the expected size, and shown under the field. PEM, DER and PKCS#8 files are not supported.</p>
    </>
  );
}
