'use client';
import type { CheckId, CheckReport } from '@sealpad/core';
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CHECK_LABEL } from '@/lib/format';
import { Status } from '../status';
import { CoinLookup } from './coin-lookup';
import { checkExample, loadExample, type Example, type Trick } from './example';
import { Ocean } from './ocean';

const NAMES: [CheckId, string][] = [
  ['record', 'Record'], ['signature', 'Signature'], ['signer', 'Signer'], ['address', 'Address'], ['solana', 'Solana'],
];

export function Dive({ children }: { children: ReactNode }) {
  const [example, setExample] = useState<Example | null>();
  const [trick, setTrick] = useState<Trick>();
  const [ticker, setTicker] = useState('');
  useEffect(() => {
    loadExample().then(setExample, () => setExample(null));
  }, []);
  // A fake is put back once its stop is out of sight, so that each one starts from the real coin.
  useEffect(() => {
    if (!trick) return;
    let seen = false;
    const watch = new IntersectionObserver(([e]) => {
      if (e!.isIntersecting) seen = true;
      else if (seen) setTrick(undefined);
    });
    watch.observe(document.getElementById(trick)!);
    return () => watch.disconnect();
  }, [trick]);
  const report = useMemo(() => (example ? checkExample(example, trick, ticker) : undefined), [example, trick, ticker]);
  const ticks = trick === 'signature' ? ticker : 'EXMPL';

  const stop = { report, trick, missing: example === null, toggle: (t: Trick) => setTrick(trick === t ? undefined : t) };
  return (
    <div className="dive">
      <Ocean fake={report?.seal === 'failed'} />

      <section className="surface">
        <h1><span>Look below</span> <span data-waterline>the surface</span></h1>
        <div className="surface-grid">
          <div>
            <p className="lede">
              Anyone can copy a coin’s name and picture. Sealpad launches yours with a post-quantum signature
              underneath, and a copy can’t bring that along.
            </p>
            <div className="row">
              <Link className="button primary" href="/launch">Launch a coin</Link>
              <a className="button" href="#record">Dive in</a>
            </div>
            <CoinLookup />
          </div>
          <div data-seal="down" />
        </div>
      </section>

      <Gauge report={report} />

      <Stop
        {...stop} id="record" width={125} side="left" title="Is this what was signed?"
        text="A seal covers exact bytes, down to the last space. This is a made-up coin for you to cheat with. The checks are the real ones, running in your browser."
        action="Slip in a space"
      >
        <p className="specimen mono" aria-label="Start of the signed record">
          {'{"v":"sealpad-record-v3",'}{trick === 'record' && <mark>&nbsp;</mark>}{`"name":"Example Coin","ticker":"${ticks}","supply":"1000000000"…`}
        </p>
      </Stop>

      <Stop
        {...stop} id="signature" width={108} side="right" title="Did anyone change it?"
        text="Two post-quantum signatures cover the terms. Change one letter and neither fits any more."
      >
        <div className="specimen">
          <label htmlFor="ticker">Change the ticker</label>
          <input
            id="ticker" value={ticks} maxLength={10} autoComplete="off" spellCheck={false}
            onChange={(e) => {
              const value = e.target.value.toUpperCase();
              setTicker(value);
              setTrick(value === 'EXMPL' ? undefined : 'signature');
            }}
          />
        </div>
      </Stop>

      <Stop
        {...stop} id="signer" width={90} side="left" title="Who held the pen?"
        text="A forger can write the same terms and sign them with a key of their own. The signatures will be fine. The creator’s wallet never vouched for that key, though."
        action="Sign with a stranger’s key"
      />

      <Stop
        {...stop} id="address" width={74} side="right" title="Is it this coin?"
        text="The signed record names one contract address. A genuine seal stuck on a copycat coin gives itself away."
        action="Stick it on a copycat"
      />

      <Stop
        {...stop} id="solana" width={60} side="left" title="Does Solana agree?"
        text="Last, the record meets the chain: name, ticker, creator, venue and supply. Promises about supply are easy to make up top."
        action="Secretly mint a billion more"
      />

      {children}
    </div>
  );
}

function Stop({ id, title, text, side, width, action, children, report, trick, missing, toggle }: {
  id: Trick; title: string; text: string; side: 'left' | 'right'; width: number; action?: string; children?: ReactNode;
  report?: CheckReport; trick?: Trick; missing: boolean; toggle(t: Trick): void;
}) {
  const check = report?.checks.find((c) => c.id === id);
  return (
    <section className="stop" id={id} data-side={side} style={{ '--squeeze': `${width}%` } as React.CSSProperties}>
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
        {children}
        {(action || trick === id) && (
          <button type="button" className={trick === id ? '' : 'cheat'} disabled={!report} onClick={() => toggle(id)}>
            {trick === id ? 'Put it back' : action}
          </button>
        )}
        <div className="verdict" aria-live="polite">
          {check ? <><Status value={CHECK_LABEL[check.status]} /> <span>{check.summary}</span></>
            : missing ? 'The example could not be loaded. Reload the page to try it.' : 'Loading the example…'}
        </div>
      </div>
      {/* The seal looks towards the words. */}
      <div data-seal={side} />
    </section>
  );
}

/** Which of the five checks the example passes right now. Also a way to jump between them. */
function Gauge({ report }: { report?: CheckReport }) {
  return (
    <nav className="gauge" aria-label="The five checks">
      {NAMES.map(([id, name], i) => {
        const status = report?.checks[i]!.status;
        return (
          <a key={id} href={`#${id}`} data-status={status}>
            <i aria-hidden="true" />
            <span>{name}</span>
            {status && <small>{CHECK_LABEL[status][0]}</small>}
          </a>
        );
      })}
    </nav>
  );
}
