import type { ReactNode } from "react";

/** Round badge with a token's first letters, in the color of its strand. */
export function TokenDot({ symbol, side }: { symbol?: string; side: "a" | "b" }) {
  return <span className={`dot dot-${side}`} aria-hidden="true">{(symbol ?? "?").slice(0, 3)}</span>;
}

/** Two tokens joined by their strands. */
export function Tie({ a, b }: { a?: string; b?: string }) {
  return (
    <span className="tie" aria-hidden="true">
      <TokenDot symbol={a} side="a" />
      <svg viewBox="0 0 80 32" className="tie-rope">
        <path d="M0 8 C40 8 40 24 80 24" className="strand-a" />
        <path d="M0 24 C40 24 40 8 80 8" className="halo" />
        <path d="M0 24 C40 24 40 8 80 8" className="strand-b" />
      </svg>
      <TokenDot symbol={b} side="b" />
    </span>
  );
}

/** How one swap fee is divided. `share` is a percentage. */
export function FeeBar({ share }: { share: number }) {
  return (
    <span className="feebar" role="img" aria-label={`${100 - share}% stays in pool A, ${share}% crosses to pool B`}>
      <span className="feebar-a" style={{ flexGrow: 100 - share }} />
      <span className="feebar-b" style={{ flexGrow: share }} />
    </span>
  );
}

export function PageHead({ title, children, aside }: { title: ReactNode; children?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="pagehead">
      <div><h1>{title}</h1>{children && <p className="lead">{children}</p>}</div>
      {aside}
    </div>
  );
}

export function Stat({ label, value, note, side }: { label: string; value: ReactNode; note?: ReactNode; side?: "a" | "b" }) {
  return (
    <div className={`stat ${side ? `stat-${side}` : ""}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}
