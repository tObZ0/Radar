// "Website is live" image for X: 1600x900. Needs site-home.png (a 1440x900 @2x homepage screenshot).
// Usage: node live-image.cjs -> live.png
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const shot = fs.readFileSync(path.join(__dirname, "site-home.png")).toString("base64");
const html = `<html><head><style>
  body{margin:0;width:1600px;height:900px;font-family:'Inter Display',Inter;background:#fff;position:relative;overflow:hidden;color:#16201b}
  .grid{position:absolute;inset:0;background-image:linear-gradient(#0b4a3d0b 1px,transparent 1px),linear-gradient(90deg,#0b4a3d0b 1px,transparent 1px);background-size:100px 100px}
  .glow{position:absolute;right:-200px;top:-100px;width:1200px;height:1100px;background:radial-gradient(closest-side,#e3f3ec,#fff0)}
  .left{position:absolute;left:96px;top:0;bottom:0;width:520px;display:flex;flex-direction:column;justify-content:center}
  .chip{display:inline-flex;align-items:center;gap:12px;align-self:flex-start;padding:10px 20px;border-radius:999px;background:#eef6f2;color:#0b4a3d;font-weight:800;font-size:20px;letter-spacing:4px}
  .dot{width:12px;height:12px;border-radius:50%;background:#16876f;box-shadow:0 0 0 6px #16876f33}
  h1{font-size:76px;line-height:1.02;font-weight:900;letter-spacing:-1.5px;margin:32px 0 0}
  .url{margin-top:22px;font-size:46px;font-weight:900;color:#0b4a3d;letter-spacing:-.5px}
  p{font-size:26px;line-height:1.45;color:#5f6a65;margin:26px 0 0;font-weight:500}
  .win{position:absolute;left:660px;top:151px;width:880px;border-radius:18px;overflow:hidden;background:#fff;
       box-shadow:0 40px 80px -20px #0b4a3d40,0 0 0 1px #e7e3d8}
  .bar{height:48px;background:#f4f2ec;display:flex;align-items:center;padding:0 18px;gap:9px;border-bottom:1px solid #e7e3d8}
  .bar i{width:13px;height:13px;border-radius:50%;display:block}
  .addr{margin-left:18px;flex:1;height:30px;border-radius:9px;background:#fff;display:flex;align-items:center;padding-left:14px;gap:8px;font:600 16px Inter;color:#16201b}
  .win .img{height:550px;background:url(data:image/png;base64,${shot}) top center/100% auto no-repeat}
</style></head><body>
  <div class="grid"></div><div class="glow"></div>
  <div class="left">
    <span class="chip"><span class="dot"></span>NOW LIVE</span>
    <h1>The Stockpot website is live.</h1>
    <div class="url">stockpott.xyz</div>
    <p>Explore how it works and preview the launch flow. Token launches open soon on Robinhood Chain.</p>
  </div>
  <div class="win">
    <div class="bar"><i style="background:#e5675c"></i><i style="background:#e9b44c"></i><i style="background:#5fbf6a"></i>
      <div class="addr"><svg width="12" height="14" viewBox="0 0 12 14"><rect x="1" y="6" width="10" height="8" rx="2" fill="#16876f"/><path d="M3.5 6V4.2a2.5 2.5 0 0 1 5 0V6" fill="none" stroke="#16876f" stroke-width="1.6"/></svg>stockpott.xyz</div></div>
    <div class="img"></div>
  </div>
</body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(__dirname, "live.png") });
  await b.close();
  console.log("wrote live.png");
})();
