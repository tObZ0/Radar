// "Loyal holders get ZEC, paid privately." 1600x900, same style as live-a.png.
// Usage: node post-assets.cjs -> post-assets.png
const { chromium } = require("playwright");
const path = require("path");
const F = "Inter Display, Inter";
const T = (x, y, s, w, f, str, ex = "") => `<text x="${x}" y="${y}" text-anchor="middle" font-family="${F}" font-size="${s}" font-weight="${w}" fill="${f}" ${ex}>${str}</text>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  <rect width="1600" height="900" fill="#fff"/>
  ${T(800, 250, 32, 800, "#16876f", "STOCKPOT", 'letter-spacing="10"')}
  ${T(800, 380, 104, 900, "#16201b", "Loyal holders get ZEC,", 'letter-spacing="-3"')}
  ${T(800, 490, 104, 900, "#0b4a3d", "paid privately.", 'letter-spacing="-3"')}
  <rect x="740" y="560" width="120" height="14" rx="7" fill="#e3a823"/>
  ${T(800, 650, 30, 600, "#5f6a65", "Launch a token. Fill its pot. Every hour, the pot pays its top 100 holders in shielded ZEC.")}
  ${T(800, 735, 40, 800, "#0b4a3d", "stockpott.xyz")}
</svg>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(__dirname, "post-assets.png") });
  await b.close();
  console.log("wrote post-assets.png");
})();
