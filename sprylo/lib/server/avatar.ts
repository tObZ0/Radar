import "server-only";
import sharp from "sharp";
import { generateSprite } from "../sprite-gen";
import type { AvatarSource, LaunchCopy, Sprite } from "../types";
import { imageToSprite } from "./pixelate";
import { spend } from "./ratelimit";

const imageKey = () => process.env.IMAGE_API_KEY || process.env.OPENAI_API_KEY;

/** Calls an OpenAI-compatible POST /images/generations endpoint. */
async function drawWithApi(key: string, description: string): Promise<Buffer> {
  const base = (process.env.IMAGE_API_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/images/generations`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: process.env.IMAGE_MODEL || "gpt-image-2.5-flare",
      prompt: `A 32x32 pixel-art game sprite of one small, cute character: ${description}. Full body, centered, facing forward. Dark one-pixel outline, flat colors, at most 12 colors, large even square pixels. Transparent background, no text, no shadow, no scenery.`,
      size: "1024x1024",
      background: "transparent",
      output_format: "png",
      n: 1,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Image API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const b64 = ((await res.json()) as { data?: { b64_json?: string }[] }).data?.[0]?.b64_json;
  if (!b64) throw new Error("The image API returned no image data.");
  return Buffer.from(b64, "base64");
}

export async function makeAvatar(
  copy: Pick<LaunchCopy, "name" | "category" | "avatarDescription">,
  variant: number,
): Promise<{ sprite: Sprite; avatarSource: AvatarSource; notice: string | null }> {
  const fallback = () => generateSprite({ name: copy.name, description: copy.avatarDescription, category: copy.category, variant });
  const key = imageKey();
  if (!key) return { sprite: fallback(), avatarSource: "sprite", notice: null };
  try {
    if (!(await spend("image"))) throw new Error("Daily image limit reached.");
    return { sprite: await imageToSprite(await drawWithApi(key, copy.avatarDescription)), avatarSource: "image", notice: null };
  } catch (e) {
    console.error("[avatar] Using the built-in sprite.", e instanceof Error ? e.message : e);
    return { sprite: fallback(), avatarSource: "sprite", notice: "The image service did not answer, so I drew a simpler avatar. You can redraw it." };
  }
}

/** A crisp square PNG of about 1024 pixels, for upload to Pons and link previews. */
export async function spritePng(sprite: Sprite): Promise<Buffer> {
  const pad = 2;
  const n = sprite.rows.length + pad * 2;
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const data = Buffer.alloc(n * n * 3);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const c = sprite.rows[y - pad]?.[x - pad];
      data.set(rgb(c && c !== "." ? sprite.palette[c.charCodeAt(0) - 97] : sprite.bg), (y * n + x) * 3);
    }
  const size = n * Math.round(1024 / n);
  return sharp(data, { raw: { width: n, height: n, channels: 3 } }).resize(size, size, { kernel: "nearest" }).png().toBuffer();
}
