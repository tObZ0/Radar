import sharp from "sharp";
import { mainColor } from "../sprite-gen";
import type { Sprite } from "../types";

const GRID = 32;
const COLORS = 20;

/** Turns any generated picture into a true 32x32 sprite, so every avatar shares one crisp format. */
export async function imageToSprite(image: Buffer): Promise<Sprite> {
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const input = sharp(image, { limitInputPixels: 4096 * 4096 }).ensureAlpha();
  // Trim the empty margin. trim() throws when there is nothing to trim.
  const trimmed = await input.clone().trim({ threshold: 20 }).png().toBuffer().catch(() => input.clone().png().toBuffer());
  const small = await sharp(trimmed)
    .resize(GRID, GRID, { fit: "contain", background: clear, kernel: "nearest" })
    .png({ palette: true, colours: COLORS, dither: 0 })
    .toBuffer();
  const px = await sharp(small).ensureAlpha().raw().toBuffer();

  const at = (i: number) => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2], px[i * 4 + 3]];
  const solid = Array.from({ length: GRID * GRID }, (_, i) => px[i * 4 + 3] >= 128);

  // Some models ignore "transparent". If so, flood the backdrop away from the edges.
  if (solid.filter(Boolean).length > GRID * GRID * 0.92) {
    const [r, g, b] = at(0);
    const same = (i: number) => { const [x, y, z] = at(i); return Math.abs(x - r) + Math.abs(y - g) + Math.abs(z - b) < 48; };
    const queue = Array.from({ length: GRID }, (_, i) => [i, i * GRID, i * GRID + GRID - 1, (GRID - 1) * GRID + i]).flat();
    while (queue.length) {
      const i = queue.pop()!;
      if (!solid[i] || !same(i)) continue;
      solid[i] = false;
      if (i % GRID > 0) queue.push(i - 1);
      if (i % GRID < GRID - 1) queue.push(i + 1);
      if (i >= GRID) queue.push(i - GRID);
      if (i < GRID * (GRID - 1)) queue.push(i + GRID);
    }
  }
  if (solid.filter(Boolean).length < GRID * GRID * 0.08) throw new Error("The generated image was almost empty.");

  const palette: string[] = [];
  const rows = Array.from({ length: GRID }, (_, y) =>
    Array.from({ length: GRID }, (_, x) => {
      const i = y * GRID + x;
      if (!solid[i]) return ".";
      const hex = `#${at(i).slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
      if (!palette.includes(hex)) palette.push(hex);
      return String.fromCharCode(97 + Math.min(palette.indexOf(hex), 25));
    }).join(""));
  const sprite: Sprite = { bg: "#F1F2F7", palette, rows };
  const tint = [1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(mainColor(sprite).slice(i, i + 2), 16)) * 0.18));
  return { ...sprite, bg: `#${tint.map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase() };
}
