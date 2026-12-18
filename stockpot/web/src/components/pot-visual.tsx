/**
 * Hero illustration: a stockpot overflowing with Stock Token coins.
 * A light, slightly see-through pot: coins fill the body and heap into a dome above the rim.
 * Coin layout is generated once with a fixed seed, so server and client render the same SVG.
 */

const TICKERS = [
  "NVDA", "TSLA", "AAPL", "MSFT", "AMZN", "META", "GOOGL", "SPY", "QQQ", "ETH", "COIN", "HOOD",
  "AMD", "NFLX", "PLTR", "UBER", "SHOP", "PYPL", "INTC", "ORCL", "CRM", "ADBE", "AVGO", "DIS",
  "NKE", "SBUX", "V", "MA", "JPM", "BAC", "WMT", "KO", "PEP", "MCD", "BA", "IBM", "GME", "SOFI",
  "RIVN", "ABNB", "SNOW", "ARM", "TSM", "MSTR", "XOM", "CVX", "LLY", "UNH", "COST", "T",
  "F", "GM", "CSCO", "QCOM", "MU", "ASML", "BABA", "SQ", "RBLX", "DKNG", "LULU", "HD", "TGT",
  "GS", "MS", "C", "AXP", "VZ", "PFE", "MRK", "CAT", "DE", "GE", "IWM", "DIA", "VTI", "GLD",
];

// face, edge, text
const TONES: [string, string, string][] = [
  ["#16876f", "#0f6352", "#ffffff"],
  ["#d69a12", "#a7770b", "#16201b"],
  ["#3f63b8", "#2e4a8c", "#ffffff"],
  ["#cc5a2e", "#9c4220", "#ffffff"],
  ["#8a63c9", "#6a4aa0", "#ffffff"],
  ["#16201b", "#000000", "#ffffff"],
  ["#2f7d64", "#215a48", "#ffffff"],
  ["#e6e1d4", "#bdb6a5", "#16201b"],
  ["#c43d5a", "#962b43", "#ffffff"],
  ["#1f8fb0", "#176c86", "#ffffff"],
];

const CX = 240;
const RIM_Y = 236;
const RX = 168;
const RY = 30;
const BODY_BOTTOM = 392;

interface Coin {
  t: string;
  x: number;
  y: number;
  r: number;
  tone: number;
  tilt: number; // 1 = facing us, < 1 = tilted
}

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

/** Height of the heap above the rim at x: a dome, highest in the middle. */
function domeTop(x: number) {
  const u = (x - CX) / (RX - 8);
  return RIM_Y - 118 * Math.max(0, 1 - u * u) ** 0.8;
}

/** Inside the pot body: between the front rim and the bottom, narrowing slightly. */
function insideBody(x: number, y: number, r: number) {
  const depth = (y - RIM_Y) / (BODY_BOTTOM - RIM_Y);
  const half = RX - 18 - depth * 34;
  return Math.abs(x - CX) + r < half && y - r > RIM_Y + 4 && y + r < BODY_BOTTOM - 22;
}

function inHeap(x: number, y: number, r: number) {
  if (Math.abs(x - CX) + r * 0.6 > RX - 6) return false;
  return y - r >= domeTop(x) - 6 && y <= RIM_Y + 10;
}

function layout(): { heap: Coin[]; inside: Coin[] } {
  const rand = rng(7);
  const placed: Coin[] = [];
  let ti = 0;
  const tryPlace = (zone: "heap" | "inside", count: number, rMin: number, rMax: number) => {
    let attempts = 0;
    let n = 0;
    while (n < count && attempts < 40000) {
      attempts++;
      const r = rMin + rand() * (rMax - rMin);
      const x = CX - RX + rand() * RX * 2;
      const y = zone === "heap" ? RIM_Y - 130 + rand() * 150 : RIM_Y + rand() * (BODY_BOTTOM - RIM_Y);
      const ok = zone === "heap" ? inHeap(x, y, r) : insideBody(x, y, r);
      if (!ok) continue;
      // a pile overlaps a little, but every coin keeps its centre clear
      if (placed.some((c) => Math.hypot(c.x - x, c.y - y) < (c.r + r) * 0.7)) continue;
      placed.push({ t: TICKERS[ti % TICKERS.length]!, x, y, r, tone: ti % TONES.length, tilt: 0.86 + rand() * 0.14 });
      ti++;
      n++;
    }
  };
  // the big names sit on top of the heap, where they read first
  tryPlace("heap", 78, 13, 19);
  const heap = placed.splice(0);
  tryPlace("inside", 60, 12, 16);
  const inside = placed.splice(0);
  heap.sort((a, b) => a.y - b.y);
  inside.sort((a, b) => a.y - b.y);
  return { heap, inside };
}

const { heap: HEAP, inside: INSIDE } = layout();

function CoinMark({ c, muted = false }: { c: Coin; muted?: boolean }) {
  const [face, edge, ink] = TONES[c.tone]!;
  const ry = c.r * c.tilt;
  const fs = c.t.length >= 4 ? c.r * 0.5 : c.t.length === 3 ? c.r * 0.6 : c.r * 0.75;
  return (
    <g opacity={muted ? 0.55 : 1}>
      <ellipse cx={c.x} cy={c.y + 3} rx={c.r} ry={ry} fill={edge} />
      <ellipse cx={c.x} cy={c.y} rx={c.r} ry={ry} fill={face} />
      <ellipse cx={c.x} cy={c.y} rx={c.r - 3} ry={ry - 3} fill="none" stroke={ink} strokeOpacity=".2" strokeWidth="1" />
      <text
        x={c.x}
        y={c.y + fs * 0.36}
        textAnchor="middle"
        fontFamily="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
        fontWeight={700}
        fontSize={fs.toFixed(1)}
        fill={ink}
      >
        {c.t}
      </text>
    </g>
  );
}

const BODY = `M${CX - RX} ${RIM_Y}
  C${CX - RX} ${RIM_Y + 80} ${CX - RX + 12} ${BODY_BOTTOM - 30} ${CX - RX + 52} ${BODY_BOTTOM - 8}
  Q${CX} ${BODY_BOTTOM + 14} ${CX + RX - 52} ${BODY_BOTTOM - 8}
  C${CX + RX - 12} ${BODY_BOTTOM - 30} ${CX + RX} ${RIM_Y + 80} ${CX + RX} ${RIM_Y}
  A${RX} ${RY} 0 0 1 ${CX - RX} ${RIM_Y} Z`;

export function PotVisual() {
  return (
    <svg
      viewBox="40 96 400 328"
      className="h-auto w-full max-w-[520px]"
      role="img"
      aria-label="A stockpot overflowing with Stock Token coins such as NVDA, TSLA, AAPL, SPY and ETH"
    >
      <defs>
        <linearGradient id="pot-glass" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#d7ebe3" stopOpacity=".78" />
          <stop offset=".3" stopColor="#f3faf7" stopOpacity=".6" />
          <stop offset="1" stopColor="#cfe5dc" stopOpacity=".82" />
        </linearGradient>
        <clipPath id="pot-clip">
          <path d={BODY} />
        </clipPath>
      </defs>

      {/* ground shadow */}
      <ellipse cx={CX} cy={BODY_BOTTOM + 12} rx={150} ry={10} fill="#16201b" opacity=".08" />

      {/* handles */}
      <path d={`M${CX - RX} ${RIM_Y + 26} h-24 a13 13 0 0 0 0 26 h22`} fill="none" stroke="#0f5c4d" strokeWidth="7" strokeLinecap="round" />
      <path d={`M${CX + RX} ${RIM_Y + 26} h24 a13 13 0 0 1 0 26 h-22`} fill="none" stroke="#0f5c4d" strokeWidth="7" strokeLinecap="round" />

      {/* back rim and the pot's interior wall */}
      <ellipse cx={CX} cy={RIM_Y} rx={RX} ry={RY} fill="#bcdccf" />
      <path d={`M${CX - RX} ${RIM_Y} A${RX} ${RY} 0 0 1 ${CX + RX} ${RIM_Y}`} fill="none" stroke="#0f5c4d" strokeWidth="6" />

      {/* coins inside the body, seen through the pot */}
      <g clipPath="url(#pot-clip)">
        {INSIDE.map((c, i) => (
          <CoinMark key={`in-${i}`} c={c} />
        ))}
      </g>

      {/* the heap above the rim */}
      {HEAP.map((c, i) => (
        <CoinMark key={`heap-${i}`} c={c} />
      ))}

      {/* body: tinted, see-through */}
      <path d={BODY} fill="url(#pot-glass)" />
      <g clipPath="url(#pot-clip)" stroke="#0f5c4d" strokeOpacity=".12" strokeWidth="1.5">
        {[RIM_Y + 52, RIM_Y + 96, RIM_Y + 140].map((y) => (
          <path key={y} d={`M${CX - RX} ${y} Q${CX} ${y + 26} ${CX + RX} ${y}`} fill="none" />
        ))}
      </g>
      <path d={BODY} fill="none" stroke="#0f5c4d" strokeWidth="4" strokeLinejoin="round" />
      <path
        d={`M${CX - RX + 26} ${RIM_Y + 46} C${CX - RX + 26} ${RIM_Y + 90} ${CX - RX + 36} ${BODY_BOTTOM - 52} ${CX - RX + 60} ${BODY_BOTTOM - 34}`}
        fill="none"
        stroke="#fff"
        strokeOpacity=".7"
        strokeWidth="6"
        strokeLinecap="round"
      />

      {/* front rim */}
      <path d={`M${CX + RX} ${RIM_Y} A${RX} ${RY} 0 0 1 ${CX - RX} ${RIM_Y}`} fill="none" stroke="#0f5c4d" strokeWidth="7" />

      {/* label plate */}
      <rect x={CX - 66} y={BODY_BOTTOM - 74} width="132" height="28" rx="14" fill="#fffdf8" stroke="#0f5c4d" strokeOpacity=".25" />
      <text x={CX} y={BODY_BOTTOM - 55.5} textAnchor="middle" fontFamily="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" fontWeight={700} fontSize="11" letterSpacing="2.4" fill="#0f5c4d">
        PAID HOURLY
      </text>
    </svg>
  );
}
