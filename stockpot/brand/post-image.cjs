// Overview image for X posts: 1600x900. Usage: node post-image.cjs -> overview.png
const { chromium } = require("playwright");
const path = require("path");
const { coin, pot } = require("./art.cjs");

const G = "#0b4a3d", G2 = "#16876f", INK = "#16201b", MUTE = "#5f6a65", SOFT = "#eef6f2";
const F = "Inter Display, Inter";
const t = (x, y, size, w, fill, s, extra = "") => `<text x="${x}" y="${y}" font-family="${F}" font-size="${size}" font-weight="${w}" fill="${fill}" ${extra}>${s}</text>`;
// "paid in" card: what every pot pays, and how
const paidIn = `<rect x="120" y="556" width="640" height="76" rx="14" fill="${SOFT}"/>
  ${coin(166, 594, 26, "ZEC", 1, 0.92, 0)}
  ${t(212, 588, 24, 800, INK, "ZEC, to shielded addresses")}
  ${t(212, 616, 19, 500, MUTE, "Recipient and amount stay off the public ledger")}`;

const steps = [["1", "Launch a token", "Fair bonding curve, no presale"], ["2", "Trading fees fill the pot", "1% fee, half goes to holders"], ["3", "ZEC every hour, privately", "Top 100 loyal holders, shielded"]];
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
  ${t(116, 248, 76, 900, INK, "Loyal holders get ZEC,", 'letter-spacing="-1.5"')}
  ${t(116, 336, 76, 900, G, "paid privately.", 'letter-spacing="-1.5"')}
  ${t(120, 410, 28, 500, MUTE, "Launch a token. Fill its pot. Every hour the pot pays")}
  ${t(120, 450, 28, 500, MUTE, "the top 100 loyal holders in shielded ZEC.")}
  ${t(120, 536, 18, 700, MUTE, "EVERY POT PAYS IN", 'letter-spacing="3"')}
  ${paidIn}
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
