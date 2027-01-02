'use client';
import { useEffect, useMemo, useState } from 'react';
import { CHECK_LABEL } from '@/lib/format';
import { Status } from '../status';
import { checkExample, loadExample, type Example, type Trick } from './example';

const TRICKS: [Trick, string][] = [
  ['record', 'Slip in a space'],
  ['signature', 'Change the ticker'],
  ['signer', 'Sign with a stranger’s key'],
  ['address', 'Stick it on a copycat'],
  ['solana', 'Mint a billion more'],
];

/** An example coin to cheat with, and the receipt of the site's real checks. */
export function Receipt() {
  const [example, setExample] = useState<Example | null>();
  const [trick, setTrick] = useState<Trick>();
  useEffect(() => {
    loadExample().then(setExample, () => setExample(null));
  }, []);
  const report = useMemo(() => (example ? checkExample(example, trick, 'FAKE') : undefined), [example, trick]);

  return (
    <div className="wrap split receipt-split">
      <div>
        <h2>Go on, try to fake it.</h2>
        <p className="lede">
          This coin is made up for you to cheat with. The checks are the real ones, running in your browser. Each gets its own
          line: Pass, Failed or Not checked.
        </p>
        <div className="row tricks">
          {TRICKS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={trick === id} disabled={!report} onClick={() => setTrick(trick === id ? undefined : id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="receipt">
        <div className="paper" aria-live="polite">
          <h3>Example Coin</h3>
          <p className="mono">{trick === 'signature' ? 'FAKE' : 'EXMPL'}</p>
          {report ? (
            <ol>
              {report.checks.map((c) => (
                <li key={c.id} data-check-line={c.status}>
                  <strong>{c.title}</strong>
                  <Status value={CHECK_LABEL[c.status]} />
                  <small>{c.summary}</small>
                </li>
              ))}
            </ol>
          ) : (
            <p>{example === null ? 'The example could not be loaded. Reload the page to try it.' : 'Checking…'}</p>
          )}
          {report && <p className="total">{report.seal === 'valid' ? 'Valid seal' : 'Seal failed'}</p>}
        </div>
      </div>
    </div>
  );
}
