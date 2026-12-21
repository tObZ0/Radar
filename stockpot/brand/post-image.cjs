// Overview image for X posts: 1600x900. Usage: node post-image.cjs -> overview.png
const { chromium } = require("playwright");
const path = require("path");
const { coin, pot } = require("./art.cjs");

const G = "#0b4a3d", G2 = "#16876f", INK = "#16201b", MUTE = "#5f6a65", SOFT = "#eef6f2";
const F = "Inter Display, Inter";
const t = (x, y, size, w, fill, s, extra = "") => `<text x="${x}" y="${y}" font-family="${F}" font-size="${size}" font-weight="${w}" fill="${fill}" ${extra}>${s}</text>`;
const SLOTS = [["NVDA", "#16876f", 40], ["TSLA", "#d69a12", 25], ["SPY", "#3f63b8", 20], ["ETH", "#cc5a2e", 15]];

// basket bar
let bx = 120, bar = "";
const BW = 620, GAP = 5;
SLOTS.forEach(([tk, col, w], i) => {
  const bw = (BW - GAP * 3) * (w / 100);
  const ink = i === 1 ? INK : "#fff";
  bar += `<rect x="${bx}" y="560" width="${bw}" height="64" rx="10" fill="${col}"/>${t(bx + 16, 589, 20, 800, ink, tk)}${t(bx + 16, 612, 18, 600, ink, `${w}%`, 'opacity=".85"')}`;
  bx += bw + GAP;
});

const steps = [["1", "Choose a basket", "Up to five Stock Tokens or ETH"], ["2", "Trading fees fill the pot", "1% fee, half goes to holders"], ["3", "Paid out every hour", "Top 100 holders, no sniping"]];
const stepRow = steps.map(([n, h, s], i) => {
  const x = 120 + i * 470;
  return `<circle cx="${x + 26}" cy="770" r="26" fill="${G}"/>${t(x + 26, 779, 24, 800, "#fff", n, 'text-anchor="middle"')}
    ${t(x + 70, 765, 26, 800, INK, h)}${t(x + 70, 797, 21, 500, MUTE, s)}`;
}).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  <defs><radialGradient id="glow" cx="1200" cy="380" r="380" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e3f3ec"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
  <rect width="1600" height="900" fill="#fff"/>
  <g stroke="${G}" stroke-opacity=".04">${Array.from({ length: 18 }, (_, i) => `<path d="M${i * 100} 0 V900M0 ${i * 100} H1600"/>`).join("")}</g>
  <rect width="1600" height="900" fill="url(#glow)"/>
  ${t(120, 150, 22, 800, G2, "STOCKPOT · ROBINHOOD CHAIN", 'letter-spacing="5"')}
  ${t(116, 248, 76, 900, INK, "Rewarding the", 'letter-spacing="-1.5"')}
  ${t(116, 336, 76, 900, G, "long-term holder.", 'letter-spacing="-1.5"')}
  ${t(120, 410, 28, 500, MUTE, "A token launchpad where trading fees buy a basket")}
  ${t(120, 450, 28, 500, MUTE, "of Stock Tokens for each project's holders.")}
  ${t(120, 540, 18, 700, MUTE, "EXAMPLE BASKET", 'letter-spacing="3"')}
  ${bar}
  ${pot({ cx: 1210, rimY: 400, s: 1.25, seed: 9, heapCount: 50, rMin: 18, rMax: 24, dome: 1.1, id: "o" })}
  <rect x="80" y="690" width="1440" height="1" fill="#e7e3d8"/>
  ${stepRow}
</svg>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(__dirname, "overview.png") });
  await b.close();
  console.log("wrote overview.png");
})();
