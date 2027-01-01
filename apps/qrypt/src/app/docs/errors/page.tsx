import type { Metadata } from "next";
import { Example, Scroll } from "@/components/docs/code";

export const metadata: Metadata = { title: "Error handling" };

export default function Page() {
  return (
    <>
      <h1>Error handling</h1>
      <p>The SDK separates two cases. A signature that is well formed but wrong makes <code>verify</code> return <code>false</code>. An input that cannot be a key or a signature at all throws.</p>
      <Example file="errors.mjs" />
      <h2>SDK error codes</h2>
      <p>Errors are <code>MlDsaError</code> or <code>SlhDsaError</code>, each with a <code>code</code>:</p>
      <Scroll label="SDK error codes">
        <table>
          <thead><tr><th>Code</th><th>Meaning</th></tr></thead>
          <tbody>
            <tr><td><code>INVALID_LENGTH</code></td><td>Wrong number of bytes. See <code>expected</code> and <code>actual</code>.</td></tr>
            <tr><td><code>INPUT_TOO_SHORT</code></td><td>Precompile input is too short (ML-DSA only).</td></tr>
            <tr><td><code>INVALID_TYPE</code></td><td>Not a <code>Uint8Array</code>.</td></tr>
            <tr><td><code>INVALID_HEX</code></td><td>Malformed hex text.</td></tr>
            <tr><td><code>INCONSISTENT_SIGNING_KEY</code></td><td>The private key is damaged.</td></tr>
            <tr><td><code>INVALID_OUTPUT</code></td><td>The precompile returned neither 0 nor 1.</td></tr>
          </tbody>
        </table>
      </Scroll>
      <h2>Contract errors</h2>
      <Scroll label="Contract errors">
        <table>
          <thead><tr><th>Error</th><th>Meaning</th></tr></thead>
          <tbody>
            <tr><td><code>SignatureRejected</code></td><td>The precompile ran and said no. Only <code>verifyAndRecord</code> raises this.</td></tr>
            <tr><td><code>PrecompileUnavailable</code></td><td>Nothing was verified: the precompile failed or does not exist here.</td></tr>
            <tr><td><code>UnsupportedAlgorithm</code></td><td>The algorithm is not 1 or 2.</td></tr>
            <tr><td><code>InvalidPublicKeyLength</code>, <code>InvalidSignatureLength</code>, <code>InvalidMessageLength</code></td><td>Wrong size, with the expected and actual values.</td></tr>
          </tbody>
        </table>
      </Scroll>
      <h2>On the network</h2>
      <ul>
        <li>Check the chain ID before trusting any result.</li>
        <li>Treat an empty result, a timeout and an RPC error as “not checked”, never as “invalid”.</li>
        <li>Simulate before sending, so that a bad signature fails before it costs gas.</li>
        <li>After sending, check both the receipt status and the event.</li>
      </ul>
    </>
  );
}
