import Link from 'next/link';
import { Dive } from '@/components/dive/dive';
import { Lines } from '@/components/dive/lines';
import { FEE_SPLIT, METEORA_DEFAULTS } from '@/lib/meteora-defaults';
import '@/styles/dive.css';

const SHARES: [string, number][] = [
  ['the creator', FEE_SPLIT.creator], ['Meteora', FEE_SPLIT.meteora], ['Sealpad', FEE_SPLIT.sealpad],
];

const QUESTIONS: [string, string][] = [
  ['Does a valid seal mean a coin is safe?', 'No. It shows who signed the launch terms and that nobody changed them. It says nothing about the price, the people or what the creator will do with their tokens.'],
  ['Does it protect my wallet from quantum computers?', 'No. Solana wallets and the coin itself still use today’s signatures. Only the signed launch record is post-quantum.'],
  ['Why two signatures?', 'ML-DSA-44 is on every seal. Creators can add SLH-DSA-128s, which rests on different mathematics, so if one is ever broken the other still holds.'],
  ['Can I seal a coin I launched on Hewn?', 'Yes, if it trades on pump.fun or Meteora and you still have the wallet that launched it. Open Launch and enter its address.'],
  ['Do I have to trust this site?', 'No. The checks run in your browser, and you can use your own Solana connection. You can also download the record and check it with other tools.'],
];

export default function Home() {
  return (
    <Dive>
      <section className="depths">
        <h2>How deep does each coin go?</h2>
        <p>The newest coins on Sealpad. A line gets longer with every check its coin passes.</p>
        <Lines />
        <p><Link href="/screener">Prices and risk flags are in the screener</Link></p>
      </section>

      <section className="seabed">
        <div className="landing">
          <div>
            <h2>Solid ground</h2>
            <p>Name it, seal it, launch it. Your wallet signs twice, once for the seal and once for the launch.</p>
            <Link className="button primary" href="/launch">Launch a coin</Link>
          </div>
          <div data-seal="left" />
        </div>
        <div className="ground" data-seabed>
          <div>
            <h3>What it costs</h3>
            <p>Launching is free apart from Solana’s own costs. On Meteora, every trade then pays {FEE_SPLIT.total}%:</p>
            <dl>
              {SHARES.filter(([, v]) => v > 0).map(([who, v]) => (
                <div key={who} style={{ '--share': v / FEE_SPLIT.creator } as React.CSSProperties}><dt>to {who}</dt><dd>{v}%</dd></div>
              ))}
            </dl>
            <p>
              The split never changes after launch. At about {METEORA_DEFAULTS.curveFullAtSol} SOL the coin moves to a permanent pool
              that nobody can empty.
            </p>
          </div>
          <div>
            <h3>Before you go back up</h3>
            {QUESTIONS.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>
    </Dive>
  );
}
