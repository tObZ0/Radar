import Link from 'next/link';

export default function Home() {
  return (
    <>
      <section className="section">
        <h1>Launch a coin with terms anyone can check</h1>
        <p>
          Sealpad signs your coin’s name, ticker, supply, creator and trade venue with a post-quantum
          signature, then launches the coin at an address that ends with that signature’s fingerprint.
        </p>
        <div className="row">
          <Link className="button primary" href="/launch">Launch a coin</Link>
          <Link className="button" href="/verify">Verify a coin</Link>
        </div>
      </section>
      <section className="section">
        <h2>How it works</h2>
        <ol>
          <li>Your browser makes an ML-DSA-44 signing key. The private key stays there.</li>
          <li>You sign the launch terms. The first six characters of the signature’s hash become the fingerprint.</li>
          <li>Your browser searches for a contract address that ends with the fingerprint.</li>
          <li>The coin launches there, on pump.fun or Meteora, and the signed record is published.</li>
        </ol>
      </section>
      <section className="section">
        <h2>What a seal does not do</h2>
        <p>
          A seal shows who signed the launch terms. It does not mean the coin is safe to buy, and it does
          not protect holders’ wallets from quantum computers.{' '}
          <Link href="/docs">Read what a seal proves</Link>.
        </p>
      </section>
    </>
  );
}
