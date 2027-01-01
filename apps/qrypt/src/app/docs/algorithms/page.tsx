import type { Metadata } from "next";
import { SizeTable } from "@/components/lab/playground";

export const metadata: Metadata = { title: "Algorithms" };

export default function Page() {
  return (
    <>
      <h1>Algorithms</h1>
      <p>QRYPT supports the two signature schemes that X Layer can verify. Both are NIST standards published in August 2024.</p>
      <SizeTable />
      <h2>ML-DSA-65</h2>
      <p>Defined in <a href="https://csrc.nist.gov/pubs/fips/204/final" target="_blank" rel="noreferrer">FIPS 204</a> and based on CRYSTALS-Dilithium. Its security rests on hard problems in module lattices, at NIST category 3. Signing and verifying take milliseconds. <strong>Use it unless you have a reason not to.</strong></p>
      <h2>SLH-DSA-SHA2-128s</h2>
      <p>Defined in <a href="https://csrc.nist.gov/pubs/fips/205/final" target="_blank" rel="noreferrer">FIPS 205</a> and based on SPHINCS+. Its security rests only on the SHA-256 hash function, at NIST category 1. The “s” variant has small signatures and slow signing. Choose it when conservative assumptions or a 32-byte public key matter more than signing speed.</p>
      <h2>Exact parameters</h2>
      <ul>
        <li>Both use the <strong>pure</strong> signing mode, not the pre-hash variants (HashML-DSA, HashSLH-DSA).</li>
        <li>The context string is always <strong>empty</strong>, because the X Layer precompiles support nothing else.</li>
        <li>Signing is <strong>hedged</strong>: it mixes in fresh randomness, so signing the same message twice gives two different valid signatures.</li>
      </ul>
      <p>A signature from another library will verify here only if it uses the same three settings. Other SLH-DSA parameter sets, such as 128f or SHAKE, are not compatible.</p>
    </>
  );
}
