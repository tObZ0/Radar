import Link from 'next/link';
import { CoinLookup } from '@/components/home/coin-lookup';
import { FreshSeals, LatestCoins, Pile, SealCount, Tanks } from '@/components/home/live-sections';
import { Receipt } from '@/components/home/receipt';
import { HashTree, Lattice, PenStroke } from '@/components/home/scheme-art';
import { HeroSeal } from '@/components/home/hero-seal';
import { SealScene } from '@/components/home/seal-scene';
import { FEE_SPLIT, METEORA_DEFAULTS } from '@/lib/meteora-defaults';
import '@/styles/home.css';

const SIGNATURES = [
  { name: 'ML-DSA-44', text: 'On every seal. Built on lattices: finding a short path through a field of points.', when: 'Always', size: '2,420 bytes', tone: 'blue', Art: Lattice },
  { name: 'SLH-DSA-128s', text: 'Yours to add. Built only on hashes, so it still holds if lattices ever fail.', when: 'Optional', size: '7,856 bytes', tone: 'coral', Art: HashTree },
  { name: 'Your wallet', text: 'Your Solana wallet vouches for the key, so nobody else can seal your coin.', when: 'Always', size: '64 bytes', tone: 'mint', Art: PenStroke },
];

const QUESTIONS: [string, string][] = [
  ['Does a valid seal mean a coin is safe?', 'No. It shows who signed the launch terms and that nobody changed them. It says nothing about the price, the people or what the creator will do with their tokens.'],
  ['Does it protect my wallet from quantum computers?', 'No. Solana wallets and the coin itself still use today’s signatures. Only the signed launch record is post-quantum.'],
  ['Do I have to trust this site?', 'No. The checks run in your browser, and you can use your own Solana connection. You can also download the record and check it with other tools.'],
  ['Can I seal a coin I launched on Hewn?', 'Yes, if it trades on pump.fun or Meteora and you still have the wallet that launched it. Open Launch and enter its address.'],
  ['Why would I add the second signature?', 'ML-DSA-44 and SLH-DSA-128s rest on different mathematics. With both, one could be broken and the seal would still hold.'],
];

export default function Home() {
  return (
    <div className="home">
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <h1>Coins, signed <br />and sealed</h1>
            <p className="hero-sub">with ML-DSA-44 and <span>SLH-DSA-128s.</span></p>
            <p className="tag">Post-quantum Solana launchpad</p>
          </div>
          <div data-seal />
          <div>
            <p>Sealpad signs your launch terms with post-quantum cryptography. Anyone can check the seal in their own browser.</p>
            <div className="row">
              <Link className="button primary" href="/launch">Launch a coin</Link>
              <Link className="button glass" href="/docs">How it works</Link>
            </div>
            <CoinLookup />
          </div>
        </div>
        <HeroSeal><SealCount /></HeroSeal>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="split">
            <h2>Fresh off the pad.</h2>
            <p>The newest coins with their seal and market cap. <Link href="/screener">The screener</Link> has prices and risk flags.</p>
          </div>
          <LatestCoins />
        </div>
      </section>

      <section className="band schemes">
        <div className="wrap">
          <div className="split">
            <h2>One seal. Up to three signatures.</h2>
            <p>Each covers a different weakness. Every one that is there has to be valid.</p>
          </div>
          <div className="blocks">
            {SIGNATURES.map(({ name, text, when, size, tone, Art }) => (
              <article key={name} data-tone={tone}>
                <h3>{name}</h3>
                <p>{text}</p>
                <Art />
                <p className="block-foot"><span>{when}</span><span>{size}</span></p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="band pile-band"><Pile /></section>

      <section className="band tank-band">
        <div className="wrap">
          <div className="split">
            <h2>Watertight, or not.</h2>
            <p>Each tank fills to the share of its latest sealed coins that pass all five checks.</p>
          </div>
          <Tanks />
        </div>
      </section>

      <section className="band receipt-band"><Receipt /></section>

      <FreshSeals />

      <section className="band launch-band">
        <div className="wrap">
          <div className="split">
            <h2>Your coin. Your key. Your seal.</h2>
            <div>
              <p>Name it, seal it in your browser, and launch it from your own wallet.</p>
              <Link className="button primary" href="/launch">Launch a coin</Link>
            </div>
          </div>
          <div className="facts-row">
            <div><h3>Free to launch</h3><p>You pay only Solana’s own costs. Your signing key never leaves your browser.</p></div>
            <div>
              <h3>{FEE_SPLIT.total}% per trade on Meteora</h3>
              <p>
                {FEE_SPLIT.creator}% to you{FEE_SPLIT.sealpad > 0 && `, ${FEE_SPLIT.sealpad}% to Sealpad`} and {FEE_SPLIT.meteora}% to Meteora.
                The split never changes after launch.
              </p>
            </div>
            <div><h3>Locked for good</h3><p>At about {METEORA_DEFAULTS.curveFullAtSol} SOL the coin moves to a permanent pool that nobody can empty.</p></div>
          </div>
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
        <SealScene />
        <div className="wrap hero-grid">
          <div>
            <h2>Look at the seal before you buy.</h2>
            <div className="row">
              <Link className="button plain" href="/verify">Check a coin</Link>
              <Link className="button glass" href="/screener">Browse coins</Link>
            </div>
          </div>
          <div data-seal />
        </div>
      </section>
    </div>
  );
}
