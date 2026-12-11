// Renders brand/video/scene.js to an H.264 MP4 (and optional stills) with Playwright + ffmpeg.
// Usage:
//   node brand/video/render.mjs                 -> public/brand/qseal-motion.mp4 (1920x1080, 30fps)
//   node brand/video/render.mjs --stills 2,6,10 -> PNG stills at those seconds (for review)
//   node brand/video/render.mjs --fps 60
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "public", "brand");
mkdirSync(OUT, { recursive: true });

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const FPS = Number(opt("fps", 30));
const stills = opt("stills", null);
const stillDir = opt("still-dir", OUT);

const browser = await chromium.launch({ args: ["--disable-gpu-vsync"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.setContent(`<html><body style="margin:0;background:#07090c"><canvas id="c" width="1920" height="1080"></canvas></body></html>`);
await page.addScriptTag({ content: readFileSync(join(HERE, "scene.js"), "utf8") });
await page.evaluate(async () => {
  await Promise.all([
    document.fonts.load('600 64px "Inter Display"'), document.fonts.load('400 26px Inter'),
    document.fonts.load('500 24px "JetBrains Mono"'), document.fonts.load('600 34px "JetBrains Mono"'),
  ]);
  window.__ctx = document.getElementById("c").getContext("2d");
});
const DURATION = await page.evaluate(() => window.QSEAL_VIDEO.DURATION);

async function frameAt(t, type = "image/jpeg") {
  const url = await page.evaluate(([t, type]) => {
    window.QSEAL_VIDEO.draw(window.__ctx, t);
    return document.getElementById("c").toDataURL(type, 0.95);
  }, [t, type]);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

if (stills) {
  for (const s of stills.split(",").map(Number)) {
    const f = join(stillDir, `qseal-motion-${String(s).replace(".", "_")}s.png`);
    writeFileSync(f, await frameAt(s, "image/png"));
    console.log("still", f);
  }
  await browser.close();
  process.exit(0);
}

const file = join(OUT, "qseal-motion.mp4");
const ff = spawn("ffmpeg", [
  "-y", "-loglevel", "error",
  "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
  file,
], { stdio: ["pipe", "inherit", "inherit"] });

const total = Math.round(DURATION * FPS);
const started = Date.now();
for (let i = 0; i < total; i++) {
  const buf = await frameAt(i / FPS);
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % FPS === 0) process.stdout.write(`\r${i}/${total} frames`);
}
ff.stdin.end();
await new Promise((r, j) => ff.on("close", (c) => (c === 0 ? r() : j(new Error(`ffmpeg exited ${c}`)))));
await browser.close();
console.log(`\nwrote ${file} (${total} frames, ${((Date.now() - started) / 1000).toFixed(0)}s)`);
