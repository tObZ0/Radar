// Renders the Stockpot profile picture and banner to PNG.
// Usage (from this folder): node generate.cjs   -> pfp.png (1000x1000), banner.png (1500x500)
const { chromium } = require("playwright");
const path = require("path");

const { TICKERS, rng, coin, pot } = require("./art.cjs");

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
  <defs><radialGradient id="bg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#e3f3ec"/><stop offset=".7" stop-color="#ffffff"/></radialGradient></defs>
  <rect width="1000" height="1000" fill="#ffffff"/>
  <circle cx="500" cy="520" r="440" fill="url(#bg)"/>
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
    <radialGradient id="glow" cx="1210" cy="260" r="330" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#d9efe6"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    <linearGradient id="line" x1="0" x2="1"><stop offset="0" stop-color="#16876f" stop-opacity="0"/><stop offset=".5" stop-color="#16876f" stop-opacity=".35"/><stop offset="1" stop-color="#16876f" stop-opacity=".08"/></linearGradient>
  </defs>
  <rect width="1500" height="500" fill="#ffffff"/>
  <g stroke="#0b4a3d" stroke-opacity=".05" stroke-width="1">${grid}</g>
  <path d="${chart}" fill="none" stroke="url(#line)" stroke-width="3" stroke-linejoin="round"/>
  <rect width="1500" height="500" fill="url(#glow)"/>
  ${falling.join("")}
  ${pot({ cx: 1210, rimY: 280, s: 1.05, seed: 5, heapCount: 60, rMin: 14, rMax: 20, dome: 1.1, id: "b" })}
  <g font-family="Inter Display, Inter">
    <text x="110" y="150" font-size="20" font-weight="700" letter-spacing="5" fill="#16876f">BUILT ON ROBINHOOD CHAIN</text>
    <text x="104" y="262" font-size="128" font-weight="900" letter-spacing="-5" fill="#0b4a3d">Stockpot</text>
    <text x="110" y="320" font-size="30" font-weight="600" fill="#16201b">Launch a token. Pick its basket.</text>
    <text x="110" y="362" font-size="30" font-weight="600" fill="#16201b" fill-opacity=".6">Every hour, fees buy stocks for your top 100 holders.</text>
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
