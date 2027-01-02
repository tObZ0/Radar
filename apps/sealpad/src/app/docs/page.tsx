import type { Metadata } from 'next';
import Link from 'next/link';
import { FEE_SPLIT, METEORA_DEFAULTS } from '@/lib/meteora-defaults';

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
          <li><a href="#costs">What it costs</a></li>
          <li><a href="#limits">Limits to know about</a></li>
        </ul>
      </nav>

      <section className="section" id="proves">
        <h2>What a seal proves</h2>
        <p>
          A valid seal shows that the creator’s wallet vouched for a post-quantum key, and that this key signed exactly these
          launch terms: name, ticker, supply, creator wallet, contract address and trade venue. Nobody has changed them since.
        </p>
        <p>
          Every seal has an ML-DSA-44 signature (FIPS 204). The creator can add a second one, SLH-DSA-128s (FIPS 205). Both are
          finished standards designed to resist quantum computers. The first rests on lattice problems and the second only on a
          hash function. When a seal has both, both must be valid, so a break of one is not enough to forge it.
        </p>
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
          <li>The creator’s browser makes a signing key and the coin’s contract address. The private keys stay in the browser; the creator can download a backup of the signing key.</li>
          <li>The browser writes the launch record, with the contract address in it, and signs it.</li>
          <li>The creator’s wallet signs a short message that names the signing key and the coin.</li>
          <li>The wallet approves the launch, and the coin is created at that address.</li>
          <li>The record, signatures and public key are published for anyone to download.</li>
        </ol>
        <p>
          A coin that already exists on pump.fun or Meteora, for example one launched on Hewn, can be sealed afterwards by the
          wallet that launched it.
        </p>
        <p>The exact byte formats, with a worked example, are in <code>packages/sealpad-core/SPEC.md</code> in the source.</p>
      </section>

      <section className="section" id="check">
        <h2>How a check works</h2>
        <p>Each step is checked separately and shows Pass, Failed or Not checked. A step that cannot be tested is Not checked and never counts as a pass.</p>
        <ol>
          <li><strong>Record.</strong> The published bytes load and are in the exact expected form.</li>
          <li><strong>Signature.</strong> Every post-quantum signature is valid for those bytes. If one is not, the step fails.</li>
          <li><strong>Signer.</strong> The public key is the one in the record, and the creator’s wallet vouched for it and for this coin.</li>
          <li><strong>Address.</strong> The signed record names this contract address.</li>
          <li><strong>Solana.</strong> The token, name, ticker, creator, venue and supply on chain match the record.</li>
        </ol>
        <p>
          The checks run in your browser. To avoid relying on this site at all, download the record, open{' '}
          <Link href="/verify">Verify</Link> and enter your own Solana RPC address, or follow the spec with your own tools.
        </p>
      </section>

      <section className="section" id="costs">
        <h2>What it costs</h2>
        <p>Sealpad charges nothing to launch. You pay Solana’s account and network fees.</p>
        <p>
          On Meteora every trade costs {FEE_SPLIT.total}%, paid in SOL: {FEE_SPLIT.creator}% goes to the
          creator{FEE_SPLIT.sealpad > 0 && <>, {FEE_SPLIT.sealpad}% to Sealpad</>} and {FEE_SPLIT.meteora}% to Meteora. Neither the creator nor Sealpad can
          change this for a coin that is already launched. About {100 - METEORA_DEFAULTS.poolSupplyPercent}% of the supply is sold on the launch curve. The
          curve is full at about {METEORA_DEFAULTS.curveFullAtSol} SOL; the rest of the supply and the SOL raised then move to a permanent pool, and
          nobody can withdraw that liquidity. On pump.fun, pump.fun sets the curve and the fees.
        </p>
      </section>

      <section className="section" id="limits">
        <h2>Limits to know about</h2>
        <ul>
          <li>
            <strong>A seal does not show when it was made.</strong> A creator can seal a coin after launching it, and the checks look the same.
          </li>
          <li>
            <strong>The wallet’s part is an ordinary signature.</strong> Solana wallets use Ed25519, so the link between the wallet
            and the key, unlike the seal itself, would not survive a quantum attack on the wallet.
          </li>
          <li>
            <strong>Records are stored by this site, not on Solana.</strong> Keep your own copy. If a stored record were changed, its checks would fail.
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
