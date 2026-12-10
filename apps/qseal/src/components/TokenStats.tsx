"use client";
import { useEffect, useState } from "react";

type Stats =
  | { available: false; reason: string }
  | { available: true; priceUsd: number | null; marketCap: number | null; liquidityUsd: number | null; volume24h: number | null; change24h: number | null; dex: string; url: string };

const usd = (n: number | null, digits = 0) =>
  n === null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: 0 });

export function TokenStats({ mint }: { mint: string }) {
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    fetch(`/api/token-stats?mint=${mint}`).then((r) => r.json()).then(setS).catch(() => setS({ available: false, reason: "Market data unreachable" }));
  }, [mint]);

  const cells: [string, string][] = s?.available
    ? [
        ["Price", s.priceUsd === null ? "—" : s.priceUsd < 0.01 ? `$${s.priceUsd.toPrecision(3)}` : usd(s.priceUsd, 4)],
        ["Market cap", usd(s.marketCap)],
        ["Liquidity", usd(s.liquidityUsd)],
        ["24h volume", usd(s.volume24h)],
      ]
    : [["Price", "—"], ["Market cap", "—"], ["Liquidity", "—"], ["24h volume", "—"]];

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cells.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-line bg-panel-2 p-4">
            <p className="text-xs text-muted">{k}</p>
            <p className="mt-1 font-mono text-lg">{s ? v : <span className="pulse-dot">…</span>}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        {s === null ? "Loading market data…" : s.available ? (
          <>24h change {s.change24h === null ? "—" : `${s.change24h > 0 ? "+" : ""}${s.change24h}%`} · source: DexScreener ({s.dex}) · <a className="text-q hover:underline" href={s.url} target="_blank" rel="noreferrer">chart ↗</a></>
        ) : `Market data unavailable: ${s.reason}.`}
      </p>
    </div>
  );
}
