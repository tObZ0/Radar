// Simple "we're live" image: 1600x900, white, pot + one line. Usage: node live-simple.cjs -> live-simple.png
const { chromium } = require("playwright");
const path = require("path");
const { pot } = require("./art.cjs");
const F = "Inter Display, Inter";
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  <rect width="1600" height="900" fill="#fff"/>
  ${pot({ cx: 800, rimY: 330, s: 0.95, seed: 9, heapCount: 40, rMin: 17, rMax: 22, dome: 1.1, id: "s" })}
  <text x="800" y="640" text-anchor="middle" font-family="${F}" font-size="96" font-weight="900" letter-spacing="-2" fill="#0b4a3d">stockpott.xyz</text>
  <text x="800" y="712" text-anchor="middle" font-family="${F}" font-size="36" font-weight="600" fill="#5f6a65">is now live</text>
</svg>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(__dirname, "live-simple.png") });
  await b.close();
  console.log("wrote live-simple.png");
})();
