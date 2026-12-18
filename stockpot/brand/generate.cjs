// Renders the Stockpot profile picture and banner to PNG.
// Usage (from this folder): node generate.cjs   -> pfp.png (1000x1000), banner.png (1500x500)
const { chromium } = require("playwright");
const path = require("path");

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
  const fs = t.length >= 4 ? r * 0.5 : t.length === 3 ? r * 0.62 : r * 0.78;
  return `<g transform="rotate(${rot} ${x} ${y})">
    <ellipse cx="${x}" cy="${y + th}" rx="${r}" ry="${ry}" fill="${edge}"/>
    <ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${face}"/>
    <ellipse cx="${x}" cy="${y}" rx="${r * 0.82}" ry="${ry * 0.82}" fill="none" stroke="${ink}" stroke-opacity=".22" stroke-width="${Math.max(1, r * 0.04)}"/>
    <path d="M${x - r * 0.62} ${y - ry * 0.52} A${r * 0.8} ${ry * 0.8} 0 0 1 ${x + r * 0.2} ${y - ry * 0.8}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="${Math.max(1.5, r * 0.07)}" stroke-linecap="round"/>
    <text x="${x}" y="${y + fs * 0.36}" text-anchor="middle" font-family="Inter Display, Inter" font-weight="800" font-size="${fs.toFixed(1)}" fill="${ink}">${t}</text>
  </g>`;
}

/** Green enamel stockpot overflowing with coins. Geometry is given at scale s around (cx, rimY). */
function pot({ cx, rimY, s, seed, heapCount, rMin, rMax, dome = 1, id }) {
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
  <ellipse cx="${cx}" cy="${BB + 14 * s}" rx="${160 * s}" ry="${12 * s}" fill="#000" opacity=".22"/>
  <ellipse cx="${cx}" cy="${rimY}" rx="${RX}" ry="${RY}" fill="#082c25"/>
  ${placed.map((c) => coin(c.x, c.y, c.r, c.t, c.tone, c.tilt, c.rot)).join("")}
  <path d="${BODY}" fill="url(#${id}-b)"/>
  <path d="${BODY}" fill="url(#${id}-s)"/>
  <path d="M${cx - RX + 24 * s} ${rimY + 44 * s} C${cx - RX + 24 * s} ${rimY + 90 * s} ${cx - RX + 34 * s} ${BB - 52 * s} ${cx - RX + 58 * s} ${BB - 34 * s}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="${8 * s}" stroke-linecap="round"/>
  ${handle(-1)}${handle(1)}
  <path d="M${cx + RX} ${rimY} A${RX} ${RY} 0 0 1 ${cx - RX} ${rimY}" fill="none" stroke="#16201b" stroke-width="${9 * s}"/>
  `;
}

function rays(cx, cy, n, len, color, opacity) {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = a0 + Math.PI / n;
    d += `M${cx} ${cy} L${cx + Math.cos(a0) * len} ${cy + Math.sin(a0) * len} L${cx + Math.cos(a1) * len} ${cy + Math.sin(a1) * len} Z `;
  }
  return `<path d="${d}" fill="${color}" opacity="${opacity}"/>`;
}

// ---------- PFP 1000x1000 ----------
const pfp = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000">
  <defs><radialGradient id="bg" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#ffd35c"/><stop offset="1" stop-color="#e09a0e"/></radialGradient></defs>
  <rect width="1000" height="1000" fill="url(#bg)"/>
  ${rays(500, 430, 28, 900, "#fff3c4", 0.28)}
  ${coin(215, 225, 44, "LLY", 7, 0.88, -18)}
  ${coin(790, 215, 50, "MSTR", 3, 0.88, 14)}
  ${coin(855, 420, 32, "ARM", 4, 0.9, 10)}
  ${coin(150, 430, 30, "GLD", 1, 0.9, -8)}
  ${pot({ cx: 500, rimY: 545, s: 1.85, seed: 11, heapCount: 34, rMin: 20, rMax: 27, dome: 1.15, id: "p" })}
</svg>`;

// ---------- Banner 1500x500 ----------
const falling = [];
{
  const rand = rng(3), spots = [];
  let i = 0, tries = 0;
  while (spots.length < 11 && tries++ < 5000) {
    const x = 880 + rand() * 600, y = 20 + rand() * 230, r = 15 + rand() * 17;
    if (x > 990 && x < 1430 && y > 95) continue; // keep the heap clear
    if (spots.some((c) => Math.hypot(c.x - x, c.y - y) < c.r + r + 14)) continue;
    spots.push({ x, y, r });
    falling.push(coin(x, y, r, ["ARM", "LLY", "MSTR", "GLD", "IWM", "DIA", "RBLX", "DKNG", "MCD", "PEP", "BA"][i], i + 3, 0.75 + rand() * 0.25, (rand() - 0.5) * 50));
    i++;
  }
}
const grid = Array.from({ length: 16 }, (_, i) => `<path d="M${i * 100} 0 V500" />`).join("") + Array.from({ length: 6 }, (_, i) => `<path d="M0 ${i * 100} H1500" />`).join("");
const chart = (() => {
  const rand = rng(21); let y = 430, d = "M0 430";
  for (let x = 0; x <= 1500; x += 30) { y = Math.max(120, Math.min(470, y - 6 + (rand() - 0.42) * 34)); d += ` L${x} ${y.toFixed(1)}`; }
  return d;
})();
const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="500" viewBox="0 0 1500 500">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#062a22"/><stop offset=".55" stop-color="#0b4a3d"/><stop offset="1" stop-color="#0f6352"/></linearGradient>
    <radialGradient id="glow" cx="1210" cy="250" r="360" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffd35c" stop-opacity=".55"/><stop offset="1" stop-color="#ffd35c" stop-opacity="0"/></radialGradient>
    <linearGradient id="line" x1="0" x2="1"><stop offset="0" stop-color="#ffd35c" stop-opacity="0"/><stop offset=".5" stop-color="#ffd35c" stop-opacity=".5"/><stop offset="1" stop-color="#ffd35c" stop-opacity=".1"/></linearGradient>
  </defs>
  <rect width="1500" height="500" fill="url(#bg)"/>
  <g stroke="#ffffff" stroke-opacity=".05" stroke-width="1">${grid}</g>
  <path d="${chart}" fill="none" stroke="url(#line)" stroke-width="3" stroke-linejoin="round"/>
  <rect width="1500" height="500" fill="url(#glow)"/>
  ${falling.join("")}
  ${pot({ cx: 1210, rimY: 280, s: 1.05, seed: 5, heapCount: 60, rMin: 14, rMax: 20, dome: 1.1, id: "b" })}
  <g font-family="Inter Display, Inter">
    <text x="110" y="150" font-size="20" font-weight="700" letter-spacing="5" fill="#ffd35c">BUILT ON ROBINHOOD CHAIN</text>
    <text x="104" y="262" font-size="128" font-weight="900" letter-spacing="-5" fill="#f4efe2">Stockpot</text>
    <text x="110" y="320" font-size="30" font-weight="600" fill="#f4efe2">Launch a token. Pick its basket.</text>
    <text x="110" y="362" font-size="30" font-weight="600" fill="#f4efe2" fill-opacity=".72">Every hour, fees buy stocks for your top 100 holders.</text>
  </g>
</svg>`;

(async () => {
  const b = await chromium.launch();
  for (const [name, svg, w, h] of [["pfp", pfp, 1000, 1000], ["banner", banner, 1500, 500]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await p.setContent(`<html><body style="margin:0">${svg}</body></html>`);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(__dirname, `${name}.png`) });
    await p.close();
  }
  await b.close();
  console.log("wrote pfp.png, banner.png");
})();
