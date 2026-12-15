// Renders brand/video/how-it-works.html to an MP4, frame by frame.
//   NODE_PATH="$(npm root -g)" node brand/video/render.mjs [--src page.html --name out-name] [--fps 30] [--size 1080x1080] [--stills --at 1,2.5]
// Output: brand/video/out/runelens-how-it-works.mp4 (1920×1080, H.264, no audio).
// --stills writes a few PNG frames only, for checking the layout.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const fps = Number(args[args.indexOf("--fps") + 1]) || 30;
const stills = args.includes("--stills");
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const src = opt("--src", "how-it-works.html");
const name = opt("--name", "runelens-how-it-works");
const at = opt("--at", "3.5,8,13.8,21.5,25.8,31").split(",").map(Number);

const load = () => {
  try { return createRequire(import.meta.url)("playwright"); }
  catch { return createRequire(join(here, "../../apps/web/package.json"))("@playwright/test"); }
};
const browser = await load().chromium.launch();
const [vw, vh] = opt("--size", "1920x1080").split("x").map(Number);
const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(join(here, src)).href + "?capture", { waitUntil: "load" });
const fonts = await page.evaluate(async () => {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => {})));
  return [...document.fonts].map((f) => f.status);
});
if (fonts.some((s) => s !== "loaded")) throw new Error(`fonts did not load: ${fonts}`);
const duration = await page.evaluate(() => window.DURATION);

if (stills) {
  for (const t of at) {
    await page.evaluate((t) => window.render(t), t);
    await page.screenshot({ path: join(out, `${name}-still-${String(t).replace(".", "_")}s.png`) });
  }
  console.log("wrote stills");
} else {
  const frames = mkdtempSync(join(tmpdir(), "runelens-frames-"));
  const total = Math.round(duration * fps);
  for (let i = 0; i < total; i++) {
    await page.evaluate((t) => window.render(t), i / fps);
    await page.screenshot({ path: join(frames, `f${String(i).padStart(5, "0")}.png`) });
    if (i % (fps * 4) === 0) console.log(`frame ${i}/${total}`);
  }
  const file = join(out, `${name}.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", join(frames, "f%05d.png"),
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file], { stdio: "inherit" });
  rmSync(frames, { recursive: true, force: true });
  console.log("wrote", file);
}
await browser.close();
