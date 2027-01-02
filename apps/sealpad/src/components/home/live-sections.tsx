'use client';
import Link from 'next/link';
import { sealLabel, shortAddress, sol, usd } from '@/lib/format';
import { coinPath, DEFAULT_NETWORK } from '@/lib/site';
import type { CoinSummary } from '@/server/solana';
import { Status } from '../status';
import { CardPile, type Card } from './card-pile';
import { useCoins } from './use-coins';

const STEPS: [string, string][] = [
  ['Record', 'The published bytes are in the exact form they were signed in.'],
  ['Signature', 'Every post-quantum signature is valid for those bytes.'],
  ['Signer', 'The creator’s wallet vouched for the key that signed.'],
  ['Address', 'The signed record names this coin and no other.'],
  ['Solana', 'Name, ticker, creator, venue and supply match the chain.'],
];

export function LatestCoins() {
  const coins = useCoins();
  return (
    <div className="latest">
      {coins === undefined ? (
        <p role="status">Loading coins and checking their seals…</p>
      ) : coins === null ? (
        <p>The coin list could not be loaded. That says nothing about any coin.</p>
      ) : !coins.length ? (
        <p>No coins on {DEFAULT_NETWORK} yet. <Link href="/launch">Launch the first one</Link>.</p>
      ) : (
        <ul>
          {coins.slice(0, 6).map((c) => (
            <li key={c.mint}>
              <Link href={coinPath(c.mint, DEFAULT_NETWORK)}>
                <strong>{c.name ?? shortAddress(c.mint)}</strong>
                <span className="muted">{c.ticker} · {c.venue ?? 'Venue not read'}</span>
                <span className="num">{usd(c.market?.marketCapUsd) ?? sol(c.market?.marketCapSol) ?? 'No market data'}</span>
                <Status value={sealLabel(c.seal)} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Pile() {
  const coins = useCoins();
  const cards: Card[] = coins?.length
    ? coins.slice(0, 7).map((c) => ({
        title: c.name ?? shortAddress(c.mint), note: c.ticker ?? '', corner: sealLabel(c.seal)[0], href: coinPath(c.mint, DEFAULT_NETWORK),
      }))
    : STEPS.map(([title, note], i) => ({ title, note, corner: `Check ${i + 1}`, href: '/docs#check' }));
  return (
    <>
      <div className="wrap split">
        <h2>{coins?.length ? 'Go on, throw them around.' : 'Five checks. Throw them around.'}</h2>
        <p>
          {coins?.length
            ? 'The newest coins on Sealpad. Drag a card, or open one to see its seal.'
            : 'Every coin page runs these five. Drag a card, or open one to read how it works. Coins will take their place here.'}
        </p>
      </div>
      <CardPile key={cards.map((c) => c.href + c.title).join()} cards={cards} />
    </>
  );
}

export function Tanks() {
  const coins = useCoins();
  const sealed = coins?.filter((c) => c.seal !== 'none') ?? [];
  const tanks: [string, string, CoinSummary[]][] = [
    ['Meteora', 'sun', sealed.filter((c) => c.venue === 'meteora')],
    ['pump.fun', 'blush', sealed.filter((c) => c.venue === 'pump.fun')],
    ['Two signatures', 'coral', sealed.filter((c) => c.signedWith?.includes('+'))],
  ];
  return (
    <div className="tanks">
      {tanks.map(([name, tone, list]) => {
        const valid = list.filter((c) => c.seal === 'valid').length;
        const level = list.length ? valid / list.length : 0;
        return (
          <div key={name} className="tank" data-tone={tone}>
            {level > 0 && <div className="water" style={{ height: `${level * 76}%` }} />}
            <h3>{name}</h3>
            <p>
              {coins === null ? 'Could not be loaded' : coins === undefined ? 'Loading…' : list.length ? (
                <><strong>{valid}</strong> of {list.length} seals valid</>
              ) : 'No sealed coins yet'}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function Receipt() {
  const coin = useCoins()?.find((c) => c.seal === 'valid');
  return (
    <div className="receipt">
      <div className="paper">
        <h3>{coin?.name ?? 'Your coin'}</h3>
        <p className="mono">{coin ? shortAddress(coin.mint) : 'What a check covers'}</p>
        <ol>
          {STEPS.map(([title, note]) => (
            <li key={title}>
              <strong>{title}</strong>
              {coin && <span>Pass</span>}
              <small>{note}</small>
            </li>
          ))}
        </ol>
        <p className="total"><strong>{coin ? 'Valid seal' : '5 checks'}</strong></p>
        <p><small>{coin ? 'Checked by this site just now. Open the coin to run it in your own browser.' : 'A step that cannot be tested is Not checked. It never counts as a pass.'}</small></p>
        {coin && <Link href={coinPath(coin.mint, DEFAULT_NETWORK)}>Open {coin.ticker ?? 'the coin'}</Link>}
      </div>
    </div>
  );
}
