import type { Metadata } from "next";
import Link from "next/link";
import { Code, Example } from "@/components/docs/code";
import { CONFIGURED_VERIFIER } from "@/lib/xlayer/verifier";

export const metadata: Metadata = { title: "Solidity contract" };

export default function Page() {
  return (
    <>
      <h1>Solidity contract</h1>
      <p><code>QryptVerifier</code> is a small wrapper around the X Layer precompiles. It checks input sizes, packs the bytes in the right order, and refuses to treat an empty response as an answer. It has no owner, no storage and no way to hold funds. It has <strong>not been audited</strong>.</p>
      <p>{CONFIGURED_VERIFIER ? <>This site uses the deployment at <code>{CONFIGURED_VERIFIER}</code> on X Layer Testnet.</> : <>This site has no shared deployment yet. You can <Link href="/xlayer/record">deploy a copy from your browser</Link>.</>}</p>
      <h2>Two functions</h2>
      <ul>
        <li><code>verify(algorithm, publicKey, message, signature)</code> is a view function that returns <code>true</code> or <code>false</code>.</li>
        <li><code>verifyAndRecord(…)</code> takes the same arguments, emits <code>SignatureVerified</code> if the signature is valid and reverts if it is not.</li>
      </ul>
      <p>The algorithm is <code>1</code> for ML-DSA-65 and <code>2</code> for SLH-DSA-SHA2-128s. The event holds keccak256 hashes of the message and the public key, not the full values.</p>
      <p>The event’s <code>submitter</code> is whoever sent the transaction. Anyone can submit someone else’s valid signature, so do not read it as the signer’s identity.</p>
      <h2>Use it in your contract</h2>
      <Example file="PqGate.sol" />
      <h2>Call it from JavaScript</h2>
      <Code title="JavaScript with viem">{`const valid = await client.readContract({
  address: verifierAddress,
  abi: qryptVerifierAbi, // from src/lib/xlayer/verifier-artifact.ts
  functionName: "verify",
  args: [1, toHex(publicKey), toHex(message), toHex(signature)],
});`}</Code>
      <h2>Full source</h2>
      <Example file="QryptVerifier.sol" />
      <p>Compiled with solc 0.8.30, optimizer at 200 runs and EVM version Shanghai. The app compares a contract’s deployed code with this build byte for byte before using it.</p>
    </>
  );
}
