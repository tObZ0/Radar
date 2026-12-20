// Shared drawing helpers for Stockpot brand images and video.
const TONES = [
  ["#16876f", "#0f6352", "#ffffff"],
  ["#d69a12", "#a7770b", "#16201b"],
  ["#3f63b8", "#2e4a8c", "#ffffff"],
  ["#cc5a2e", "#9c4220", "#ffffff"],
  ["#8a63c9", "#6a4aa0", "#ffffff"],
  ["#16201b", "#000000", "#ffffff"],
  ["#f4efe2", "#c9c0a8", "#16201b"],
  ["#c43d5a", "#962b43", "#ffffff"],
  ["#1f8fb0", "#176c86", "#ffffff"],
];
const TICKERS = ["NVDA","TSLA","AAPL","SPY","ETH","MSFT","AMZN","META","GOOGL","QQQ","COIN","HOOD","AMD","NFLX","PLTR","AVGO","JPM","V","MA","WMT","KO","COST","TSM","UBER","SHOP","DIS","NKE","ORCL","CRM","GME","SOFI","ABNB","SNOW","MU","GS","XOM","IBM","INTC","QCOM","CAT","GE","JNJ","PG","HD","CVX","BAC","ADBE","T","F","GM","PFE"];

function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

function coin(x, y, r, t, tone, tilt = 0.9, rot = 0) {
  const [face, edge, ink] = TONES[tone % TONES.length];
  const ry = r * tilt, th = Math.max(3, r * 0.16);
  const fs = t.length >= 6 ? r * 0.36 : t.length === 5 ? r * 0.42 : t.length === 4 ? r * 0.5 : t.length === 3 ? r * 0.62 : r * 0.78;
  return `<g transform="rotate(${rot} ${x} ${y})">
    <ellipse cx="${x}" cy="${y + th}" rx="${r}" ry="${ry}" fill="${edge}"/>
    <ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${face}"/>
    <ellipse cx="${x}" cy="${y}" rx="${r * 0.82}" ry="${ry * 0.82}" fill="none" stroke="${ink}" stroke-opacity=".22" stroke-width="${Math.max(1, r * 0.04)}"/>
    <path d="M${x - r * 0.62} ${y - ry * 0.52} A${r * 0.8} ${ry * 0.8} 0 0 1 ${x + r * 0.2} ${y - ry * 0.8}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="${Math.max(1.5, r * 0.07)}" stroke-linecap="round"/>
    <text x="${x}" y="${y + fs * 0.36}" text-anchor="middle" font-family="Inter Display, Inter" font-weight="800" font-size="${fs.toFixed(1)}" fill="${ink}">${t}</text>
  </g>`;
}

/** Green enamel stockpot overflowing with coins. Geometry is given at scale s around (cx, rimY). */
function pot({ cx, rimY, s, seed, heapCount, rMin, rMax, dome = 1, id, show = Infinity }) {
  const RX = 168 * s, RY = 30 * s, BB = rimY + 156 * s;
  const rand = rng(seed);
  const domeTop = (x) => rimY - 125 * s * dome * Math.max(0, 1 - ((x - cx) / (RX - 8 * s)) ** 2) ** 0.8;
  const placed = [];
  let ti = 0, attempts = 0;
  while (placed.length < heapCount && attempts++ < 60000) {
    const r = (rMin + rand() * (rMax - rMin)) * s;
    const x = cx - RX + rand() * RX * 2;
    const y = rimY - 140 * s * dome + rand() * 160 * s;
    if (Math.abs(x - cx) + r * 0.6 > RX - 6 * s) continue;
    if (!(y - r >= domeTop(x) - 6 * s && y <= rimY + 10 * s)) continue;
    if (placed.some((c) => Math.hypot(c.x - x, c.y - y) < (c.r + r) * 0.72)) continue;
    placed.push({ x, y, r, t: TICKERS[ti % TICKERS.length], tone: ti, tilt: 0.84 + rand() * 0.16, rot: (rand() - 0.5) * 16 });
    ti++;
  }
  // when filling up, the lowest coins land first
  placed.sort((a, b) => b.y - a.y);
  placed.splice(Math.max(0, Math.floor(show)));
  placed.sort((a, b) => a.y - b.y);
  const BODY = `M${cx - RX} ${rimY} C${cx - RX} ${rimY + 80 * s} ${cx - RX + 12 * s} ${BB - 30 * s} ${cx - RX + 52 * s} ${BB - 8 * s} Q${cx} ${BB + 14 * s} ${cx + RX - 52 * s} ${BB - 8 * s} C${cx + RX - 12 * s} ${BB - 30 * s} ${cx + RX} ${rimY + 80 * s} ${cx + RX} ${rimY} A${RX} ${RY} 0 0 1 ${cx - RX} ${rimY} Z`;
  const handle = (side) => {
    const wall = cx + side * (RX - s), top = rimY + 18 * s, bottom = rimY + 62 * s, reach = 46 * s * side;
    return `<path d="M${wall} ${top} C${wall + reach} ${top - 8 * s} ${wall + reach} ${bottom + 8 * s} ${wall} ${bottom}" fill="none" stroke="#16201b" stroke-width="${11 * s}" stroke-linecap="round"/>
      <path d="M${wall + side * 8 * s} ${top - 1.5 * s} C${wall + reach * 0.78} ${top - 6 * s} ${wall + reach * 0.9} ${top + 10 * s} ${wall + reach * 0.72} ${top + 18 * s}" fill="none" stroke="#4a5a52" stroke-opacity=".8" stroke-width="${3 * s}" stroke-linecap="round"/>
      ${[top, bottom].map((y) => `<rect x="${wall - 7 * s}" y="${y - 9 * s}" width="${14 * s}" height="${18 * s}" rx="${5 * s}" fill="#16201b"/><circle cx="${wall}" cy="${y}" r="${2.4 * s}" fill="#4a5a52"/>`).join("")}`;
  };
  return `
  <defs>
    <linearGradient id="${id}-b" x1="0" x2="1"><stop offset="0" stop-color="#0b4a3d"/><stop offset=".32" stop-color="#1a8068"/><stop offset="1" stop-color="#0a3f34"/></linearGradient>
    <linearGradient id="${id}-s" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-opacity=".3"/><stop offset=".16" stop-opacity="0"/><stop offset=".85" stop-opacity="0"/><stop offset="1" stop-opacity=".2"/></linearGradient>
  </defs>
  <ellipse cx="${cx}" cy="${BB + 14 * s}" rx="${160 * s}" ry="${12 * s}" fill="#0b4a3d" opacity=".12"/>
  <ellipse cx="${cx}" cy="${rimY}" rx="${RX}" ry="${RY}" fill="#082c25"/>
  ${placed.map((c) => coin(c.x, c.y, c.r, c.t, c.tone, c.tilt, c.rot)).join("")}
  <path d="${BODY}" fill="url(#${id}-b)"/>
  <path d="${BODY}" fill="url(#${id}-s)"/>
  <path d="M${cx - RX + 24 * s} ${rimY + 44 * s} C${cx - RX + 24 * s} ${rimY + 90 * s} ${cx - RX + 34 * s} ${BB - 52 * s} ${cx - RX + 58 * s} ${BB - 34 * s}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="${8 * s}" stroke-linecap="round"/>
  ${handle(-1)}${handle(1)}
  <path d="M${cx + RX} ${rimY} A${RX} ${RY} 0 0 1 ${cx - RX} ${rimY}" fill="none" stroke="#16201b" stroke-width="${9 * s}"/>
  `;
}


module.exports = { TONES, TICKERS, rng, coin, pot };
