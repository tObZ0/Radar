import type { CheckReport } from '@sealpad/core';
import { CHECK_LABEL } from '@/lib/format';
import { Status } from './status';

export function CheckList({ report }: { report: CheckReport }) {
  return (
    <ol className="checks" aria-label="Seal checks">
      {report.checks.map((c, i) => (
        <li key={c.id} data-check={c.id} data-status={c.status}>
          <Status value={CHECK_LABEL[c.status]} />
          <div>
            <h3>{i + 1}. {c.title}</h3>
            <p>{c.summary}</p>
            {c.details.length > 0 && (
              <ul>{c.details.map((d) => <li key={d}>{d}</li>)}</ul>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
