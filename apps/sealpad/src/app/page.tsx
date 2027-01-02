import Link from 'next/link';
import { CoinLookup } from '@/components/home/coin-lookup';
import { LatestCoins, Pile, Receipt, Tanks } from '@/components/home/live-sections';
import { SealScene } from '@/components/home/seal-scene';
import { FEE_SPLIT, METEORA_DEFAULTS } from '@/lib/meteora-defaults';
import '@/styles/home.css';

const SHARES: [string, number][] = [['Creator', FEE_SPLIT.creator], ['Meteora', FEE_SPLIT.meteora], ['Sealpad', FEE_SPLIT.sealpad]];

const QUESTIONS: [string, string][] = [
  ['Does a valid seal mean a coin is safe?', 'No. It shows who signed the launch terms and that nobody changed them. It says nothing about the price, the people or what the creator will do with their tokens.'],
  ['Does it protect my wallet from quantum computers?', 'No. Solana wallets and the coin itself still use today’s signatures. Only the signed launch record is post-quantum.'],
  ['Do I have to trust this site?', 'No. The checks run in your browser, and you can use your own Solana connection. You can also download the record and check it with other tools.'],
  ['Can I seal a coin I launched on Hewn?', 'Yes, if it trades on pump.fun or Meteora and you still have the wallet that launched it. Open Launch and enter its address.'],
  ['What is the second signature for?', 'ML-DSA-44 and SLH-DSA-128s rest on different mathematics. With both, one could be broken and the seal would still hold.'],
];

export default function Home() {
  return (
    <div className="home">
      <section className="hero">
        <SealScene />
        <div className="wrap">
          <h1>Signed, sealed, launched.</h1>
          <p className="lede">
            Sealpad launches your Solana coin with a post-quantum signature on its terms. Anyone can check it in their own browser.
          </p>
          <div className="row">
            <Link className="button primary" href="/launch">Launch a coin</Link>
            <Link className="button plain" href="/docs">How it works</Link>
          </div>
          <CoinLookup />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="split">
            <h2>Every coin, with its seal in plain sight.</h2>
            <p><Link href="/screener">Open the screener</Link> for prices, filters and risk flags.</p>
          </div>
          <LatestCoins />
        </div>
      </section>

      <section className="band schemes">
        <div className="wrap">
          <h2>One seal. Up to two signatures.</h2>
          <div className="blocks">
            <article data-tone="sea">
              <h3>ML-DSA-44</h3>
              <p>On every seal. A finished NIST standard built on lattices, and quick to sign and check.</p>
              <p className="big">2,420 <small>bytes</small></p>
            </article>
            <article data-tone="blush">
              <h3>SLH-DSA-128s</h3>
              <p>Yours to add. Also a finished NIST standard, built on nothing but a hash function. It is a backup if lattices ever fail.</p>
              <p className="big">7,856 <small>bytes</small></p>
            </article>
          </div>
        </div>
      </section>

      <section className="band pile-band"><Pile /></section>

      <section className="band tank-band">
        <div className="wrap">
          <div className="split">
            <h2>Sealed, and holding water.</h2>
            <p>Each tank fills to the share of its latest sealed coins that pass all five checks.</p>
          </div>
          <Tanks />
        </div>
      </section>

      <section className="band receipt-band">
        <div className="wrap split">
          <div>
            <h2>Every check gets its own line.</h2>
            <p className="lede">
              No scores and no badges for sale. Each of the five checks says Pass, Failed or Not checked, and tells you why.
            </p>
            <Link className="button plain" href="/verify">Verify a coin</Link>
          </div>
          <Receipt />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="split">
            <h2>Free to launch. {FEE_SPLIT.total}% per trade.</h2>
            <p>
              For coins on Meteora. You pay Solana’s own launch costs, and this split is fixed for good when the coin launches. At
              about {METEORA_DEFAULTS.curveFullAtSol} SOL the coin moves to a permanent pool that nobody can empty.
            </p>
          </div>
          <dl className="shares">
            {SHARES.filter(([, v]) => v > 0).map(([who, v]) => (
              <div key={who} data-who={who} style={{ flexGrow: v }}><dt>{who}</dt><dd>{v}%</dd></div>
            ))}
          </dl>
        </div>
      </section>

      <section className="band">
        <div className="wrap split questions">
          <h2>Fair questions.</h2>
          <div>
            {QUESTIONS.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>

      <section className="closing">
        <div className="wrap">
          <h2>Put your name to it.</h2>
          <Link className="button primary" href="/launch">Launch a coin</Link>
        </div>
      </section>
    </div>
  );
}
