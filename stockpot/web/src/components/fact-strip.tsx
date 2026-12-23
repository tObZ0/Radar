const FACTS = [
  ["1%", "trading fee"],
  ["50%", "of fees to holders"],
  ["ZEC", "hourly, to shielded addresses"],
  ["Top 100", "loyal holders"],
  ["≥ 6 months", "team vesting"],
  ["0%", "token tax"],
] as const;

export function FactStrip() {
  return (
    <div className="border-y border-line bg-card">
      <dl className="mx-auto grid max-w-6xl grid-cols-2 px-5 sm:grid-cols-3 lg:grid-cols-6">
        {FACTS.map(([v, k]) => (
          <div key={k} className="border-line py-5 lg:border-l lg:px-5 lg:first:border-l-0 lg:first:pl-0">
            <dt className="sr-only">{k}</dt>
            <dd className="text-lg font-semibold tracking-tight">{v}</dd>
            <dd className="text-xs text-muted">{k}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
