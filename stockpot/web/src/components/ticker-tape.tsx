const ITEMS = ["NVDA", "TSLA", "AAPL", "SPY", "MSFT", "AMZN", "META", "GOOGL", "ETH", "QQQ", "COIN", "HOOD"];

export function TickerTape() {
  const row = [...ITEMS, ...ITEMS];
  return (
    <div className="overflow-hidden border-y border-line bg-ink py-2 text-paper" aria-hidden>
      <div className="tape flex w-max gap-8 font-mono text-xs tracking-widest">
        {row.map((t, i) => (
          <span key={i} className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-gold" />
            {t} → HOLDERS
          </span>
        ))}
      </div>
    </div>
  );
}
