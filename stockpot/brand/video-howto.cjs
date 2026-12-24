// "How to launch on Stockpot": a real recording of https://stockpott.xyz/launch with step captions.
// Usage (from this folder): node video-howto.cjs  -> how-to-launch.mp4
// Nothing is submitted: no wallet is connected, so no transaction can be sent.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const SITE = process.env.SITE || "https://stockpott.xyz";
const W = 1920, H = 1080;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const OVERLAY = `
  #hx-cap{position:fixed;left:50%;bottom:48px;transform:translateX(-50%);z-index:99999;display:flex;gap:18px;align-items:center;
    background:#0b4a3d;color:#fff;border-radius:22px;padding:22px 34px;font:600 30px/1.25 Inter,system-ui,sans-serif;
    box-shadow:0 18px 50px rgba(0,0,0,.25);max-width:1500px;transition:opacity .35s}
  #hx-cap b{background:#e3a823;color:#16201b;border-radius:999px;min-width:52px;height:52px;display:grid;place-items:center;font-weight:900;flex:none}
  #hx-cap small{display:block;font-weight:500;font-size:22px;opacity:.85;margin-top:4px}
  .hx-ring{outline:5px solid #e3a823 !important;outline-offset:6px !important;border-radius:14px;transition:outline-color .3s}
  /* No wallet is connected while recording, so hide the address warnings a connected wallet would fill in. */
  aside ul.text-down{display:none !important}
  #hx-card{position:fixed;inset:0;z-index:100000;background:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 160px;
    font-family:Inter,system-ui,sans-serif;transition:opacity .5s}
  #hx-card h1{font-size:110px;font-weight:900;color:#0b4a3d;letter-spacing:-4px;margin:0}
  #hx-card p{font-size:44px;color:#6b7570;font-weight:600;margin:16px 0 0}
  #hx-card .g{color:#16876f}
`;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stockpot-howto-"));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir, size: { width: W, height: H } } });
  const p = await ctx.newPage();

  const css = () => p.addStyleTag({ content: OVERLAY });
  const card = (html) => p.evaluate((h) => { let c = document.getElementById("hx-card"); if (!c) { c = document.createElement("div"); c.id = "hx-card"; document.body.append(c); } c.style.opacity = "1"; c.innerHTML = h; }, html);
  const uncard = () => p.evaluate(() => { const c = document.getElementById("hx-card"); if (c) { c.style.opacity = "0"; setTimeout(() => c.remove(), 600); } });
  const cap = (n, text, sub = "") => p.evaluate(([n, t, s]) => {
    let c = document.getElementById("hx-cap"); if (!c) { c = document.createElement("div"); c.id = "hx-cap"; document.body.append(c); }
    c.innerHTML = `<b>${n}</b><div>${t}${s ? `<small>${s}</small>` : ""}</div>`;
  }, [n, text, sub]);
  const ring = async (loc) => { await p.evaluate(() => document.querySelectorAll(".hx-ring").forEach((e) => e.classList.remove("hx-ring"))); if (loc) await loc.evaluate((e) => e.classList.add("hx-ring")); };
  const to = async (loc) => { await loc.evaluate((e) => e.scrollIntoView({ behavior: "smooth", block: "center" })); await wait(900); };
  const type = async (loc, s, delay = 55) => { await loc.click(); await loc.pressSequentially(s, { delay }); };
  const field = (label) => p.locator("label", { has: p.locator("span", { hasText: label }) }).locator("input, textarea, select").first();

  // Show a plain white cover from the very first paint, so the video opens on the title card.
  await p.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const c = document.createElement("div"); c.id = "hx-card";
      c.style.cssText = "position:fixed;inset:0;z-index:100000;background:#fff";
      document.body.append(c);
    });
  });
  await p.goto(`${SITE}/launch/`, { waitUntil: "networkidle" });
  await css();
  await card(`<h1>How to launch<br/>on Stockpot</h1><p>Six steps · about two minutes · <span class="g">stockpott.xyz/launch</span></p>`);
  await wait(3200);
  await uncard();
  await wait(700);

  const connect = p.getByRole("button", { name: /connect wallet/i }).first();
  await cap(1, "Open stockpott.xyz/launch and connect your wallet", "Any wallet on Robinhood Chain. Stockpot never asks for a seed phrase or private key.");
  await ring(connect);
  await wait(4200);

  await ring(null);
  const name = field("Name");
  await to(name);
  await cap(2, "Name your token and pick a ticker");
  await ring(name); await type(name, "Relay Network");
  const tick = field("Ticker");
  await ring(tick); await type(tick, "RELAY", 110);
  await wait(900);

  const desc = field("What does it do?");
  await to(desc);
  await cap(3, "Say what it does, and add your links", "Holders see this on the token page.");
  await ring(desc);
  await type(desc, "Relay is a payments API for onchain merchants. $RELAY gives fee discounts and priority settlement.", 22);
  const web = field("Website");
  await ring(web); await type(web, "https://relay.example", 40);
  await wait(900);

  await ring(null);
  const rewards = p.getByRole("heading", { name: /Holder rewards/i });
  await to(rewards);
  await cap(4, "Holder rewards are automatic: ZEC, paid privately", "Half of every 1% trading fee fills the pot. Every hour the top 100 holders get ZEC.");
  await ring(rewards.locator("xpath=.."));
  await wait(4800);

  const team = p.getByRole("heading", { name: /Treasury & team/i });
  await to(team);
  await cap(5, "Set your treasury, an optional team allocation and an initial buy", "Team tokens vest on-chain for at least 6 months. The initial buy stops front-runners.");
  await ring(team.locator("xpath=.."));
  await wait(3200);
  const buy = field("ETH");
  await to(buy);
  await ring(buy); await type(buy, "0.05", 150);
  await wait(1200);

  await ring(null);
  const aside = p.locator("aside").first();
  await to(aside);
  await cap(6, "Check the preview, press Launch token, confirm in your wallet", "Once your wallet is connected, the button here becomes “Launch token”.");
  await ring(aside);
  await wait(5200);

  await ring(null);
  await p.evaluate(() => document.getElementById("hx-cap")?.remove());
  await card(`<h1>Launch a token.<br/>Fill its pot.</h1><p class="g" style="font-weight:800;font-size:56px">Loyal holders get ZEC, paid privately.</p><p>stockpott.xyz</p>`);
  await wait(4000);

  const v = p.video();
  await ctx.close();
  await b.close();
  const raw = await v.path();
  const out = path.join(__dirname, "how-to-launch.mp4");
  // Trim the blank first moment while the page loads, then encode for X.
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", process.env.TRIM || "0.3", "-i", raw, "-r", "30",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-preset", "slow", "-movflags", "+faststart", out]);
  fs.rmSync(dir, { recursive: true });
  console.log("wrote", out);
})();
