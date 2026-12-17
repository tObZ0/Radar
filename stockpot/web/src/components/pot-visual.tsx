/** Hero illustration: a pot filling with Stock Token coins. Pure SVG, no external images. */
const COINS = [
  { t: "NVDA", x: 92, y: 96, r: 30, c: "#0f5c4d" },
  { t: "TSLA", x: 158, y: 78, r: 34, c: "#e0a526" },
  { t: "ETH", x: 222, y: 98, r: 28, c: "#3f4a73" },
  { t: "AAPL", x: 126, y: 140, r: 26, c: "#16201b" },
  { t: "SPY", x: 192, y: 142, r: 27, c: "#7a5c12" },
  { t: "MSFT", x: 256, y: 138, r: 22, c: "#2f7d64" },
  { t: "AMZN", x: 62, y: 140, r: 20, c: "#b4531a" },
];

export function PotVisual() {
  return (
    <svg viewBox="0 0 320 300" className="h-auto w-full max-w-[420px]" role="img" aria-label="A pot filled with stock token coins">
      {[110, 160, 210].map((x, i) => (
        <path key={x} className="steam" style={{ animationDelay: `${i * 0.9}s` }} d={`M${x} 40 q-8 -10 0 -20 q8 -10 0 -20`} fill="none" stroke="#b9b2a2" strokeWidth="3" strokeLinecap="round" />
      ))}
      {COINS.map((c, i) => (
        <g key={c.t} className="bob" style={{ animationDelay: `${i * 0.35}s` }}>
          <circle cx={c.x} cy={c.y} r={c.r} fill={c.c} />
          <circle cx={c.x} cy={c.y} r={c.r - 4} fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth="2" />
          <text x={c.x} y={c.y + 4} textAnchor="middle" fontFamily="ui-monospace, monospace" fontWeight="700" fontSize={c.r * 0.42} fill="#fff">
            {c.t}
          </text>
        </g>
      ))}
      <rect x="20" y="158" width="280" height="22" rx="11" fill="#16201b" />
      <path d="M38 180 h244 v54 a46 46 0 0 1 -46 46 h-152 a46 46 0 0 1 -46 -46 z" fill="#0f5c4d" />
      <path d="M60 206 h200" stroke="#fff" strokeOpacity=".18" strokeWidth="6" strokeLinecap="round" />
      <rect x="4" y="190" width="26" height="12" rx="6" fill="#16201b" />
      <rect x="290" y="190" width="26" height="12" rx="6" fill="#16201b" />
      <text x="160" y="248" textAnchor="middle" fontFamily="ui-monospace, monospace" fontWeight="700" fontSize="15" fill="#e2efe9" letterSpacing="2">
        PAID HOURLY
      </text>
    </svg>
  );
}
