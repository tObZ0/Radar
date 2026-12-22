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
// X puts the profile picture over the bottom-left (about x < 470, y > 320) and crops the edges on
// some screens, so the text starts right of the avatar and nothing important sits near the edges.
const grid = Array.from({ length: 16 }, (_, i) => `<path d="M${i * 100} 0 V500" />`).join("") + Array.from({ length: 6 }, (_, i) => `<path d="M0 ${i * 100} H1500" />`).join("");
const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="500" viewBox="0 0 1500 500">
  <defs>
    <radialGradient id="glow" cx="1250" cy="250" r="300" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e3f3ec"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1500" height="500" fill="#ffffff"/>
  <g stroke="#0b4a3d" stroke-opacity=".045" stroke-width="1">${grid}</g>
  <rect width="1500" height="500" fill="url(#glow)"/>
  ${pot({ cx: 1250, rimY: 300, s: 0.92, seed: 5, heapCount: 46, rMin: 15, rMax: 21, dome: 1.1, id: "b" })}
  <g font-family="Inter Display, Inter">
    <text x="476" y="160" font-size="19" font-weight="800" letter-spacing="5" fill="#16876f">BUILT ON ROBINHOOD CHAIN</text>
    <text x="470" y="268" font-size="118" font-weight="900" letter-spacing="-3" fill="#0b4a3d">Stockpot</text>
    <text x="476" y="322" font-size="28" font-weight="600" fill="#16201b">Launch a token. Pick its basket.</text>
    <text x="476" y="360" font-size="28" font-weight="600" fill="#16201b" fill-opacity=".6">Every hour, fees buy stocks for holders.</text>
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
