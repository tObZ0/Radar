import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Docs' };

export default function Docs() {
  return (
    <>
      <h1>Docs</h1>
      <nav aria-label="On this page">
        <ul>
          <li><a href="#proves">What a seal proves</a></li>
          <li><a href="#made">How a seal is made</a></li>
          <li><a href="#check">How a check works</a></li>
          <li><a href="#limits">Limits to know about</a></li>
        </ul>
      </nav>

      <section className="section" id="proves">
        <h2>What a seal proves</h2>
        <p>
          A valid seal shows that the holder of one signing key signed exactly these launch terms: name,
          ticker, supply, creator wallet and trade venue.
        </p>
        <p>
          Each seal holds two signatures, and both must be valid. ML-DSA-44 (FIPS 204) and SLH-DSA-128s (FIPS 205)
          are finished standards designed to resist quantum computers. The first rests on lattice problems and the
          second only on a hash function, so a break of one is not enough to forge a seal.
        </p>
        <p>If the signer is also tied to the creator wallet, it shows that the wallet’s owner vouched for that key and for this exact contract address.</p>
        <p>A seal does not show that:</p>
        <ul>
          <li>the coin is safe, fairly distributed or worth buying;</li>
          <li>the creator is honest, or who they are in real life;</li>
          <li>anyone’s wallet is protected from quantum computers. Solana wallets and the coin itself still use Ed25519.</li>
        </ul>
      </section>

      <section className="section" id="made">
        <h2>How a seal is made</h2>
        <ol>
          <li>The creator’s browser makes a key pair for each scheme. The private keys stay in the browser; the creator can download a backup. Below, “the key” means both together.</li>
          <li>The browser writes the launch record. It leaves out the contract address, which is not known yet.</li>
          <li>Both schemes sign the same record, which holds both public keys.</li>
          <li>The two signatures are joined, hashed with SHA-256 and written in base58. The first six characters are the fingerprint. Base58 has no 0, O, I or lowercase l.</li>
          <li>The browser searches for a contract address that ends with the fingerprint.</li>
          <li>The creator’s wallet signs a statement naming the key and that address. This step is optional.</li>
          <li>The coin launches at that address, and the record, signatures and public keys are published.</li>
        </ol>
        <p>The exact byte formats, with a worked example, are in <code>packages/sealpad-core/SPEC.md</code> in the source.</p>
      </section>

      <section className="section" id="check">
        <h2>How a check works</h2>
        <p>Each step is checked separately and shows Pass, Failed or Not checked. A step that cannot be tested is Not checked and never counts as a pass.</p>
        <ol>
          <li><strong>Record.</strong> The published bytes load and are in the exact expected form.</li>
          <li><strong>Signature.</strong> Both signatures are valid for those bytes. If either is not, the step fails.</li>
          <li><strong>Signer.</strong> The public key is the one in the record. This step also says whether the key is tied to the creator wallet.</li>
          <li><strong>Fingerprint.</strong> The contract address ends with the fingerprint recomputed from the signature.</li>
          <li><strong>Solana.</strong> The token, name, ticker, creator, venue and supply on chain match the record.</li>
        </ol>
        <p>
          The checks run in your browser. To avoid relying on this site at all, download the record, open{' '}
          <Link href="/verify">Verify</Link> and enter your own Solana RPC address, or follow the spec with your own tools.
        </p>
      </section>

      <section className="section" id="limits">
        <h2>Limits to know about</h2>
        <ul>
          <li>
            <strong>The ending alone proves nothing.</strong> Six characters can be copied by anyone willing to search.
            The full signature check is the real proof.
          </li>
          <li>
            <strong>“Not tied” matters.</strong> A record does not name its contract address, and on pump.fun the launcher can
            name any wallet as creator. So without the wallet statement, someone else could have made the key, or copied a
            published record to a second address with the same ending, and still pass all five checks.
          </li>
          <li>
            <strong>The wallet tie is an ordinary signature.</strong> Solana wallets use Ed25519, so the tie, unlike the
            seal itself, would not survive a quantum attack on the wallet.
          </li>
          <li>
            <strong>The creator shown by the venue can change.</strong> If a venue later replaces it with a program
            account, for example for fee sharing, the creator can no longer be read and the Solana step becomes Not checked.
          </li>
        </ul>
      </section>
    </>
  );
}
