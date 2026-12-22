import type { Mood } from "@/lib/beast/life";
import { FOOT, TOE } from "./footprint";

/** Draws a visitor's footprint as a 1200 × 1200 image and shares it, or downloads it where sharing files is unsupported. */
export async function shareFootprint({ name, height, mood, color }: { name: string; height: number; mood: Mood; color: string }) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1200;
  const c = canvas.getContext("2d")!;
  const rect = (fill: string, y: number, h: number) => {
    c.fillStyle = fill;
    c.fillRect(0, y, 1200, h);
  };
  rect("#f6e3b4", 0, 1200);
  rect("#c9794a", 860, 340);
  c.fillStyle = "#b3643a";
  for (let x = 0; x < 1200; x += 100) c.fillRect(x, 860, 50, 26);
  c.save();
  c.translate(324, 220);
  c.scale(46, 46);
  c.fillStyle = color;
  for (const d of FOOT) c.fill(new Path2D(d));
  c.fillStyle = "#f7931a";
  c.fill(new Path2D(TOE));
  c.restore();
  const font = getComputedStyle(document.body).fontFamily;
  const text = (s: string, y: number, size: number, weight: number, fill: string) => {
    c.font = `${weight} ${size}px ${font}`;
    c.fillStyle = fill;
    c.textAlign = "center";
    c.fillText(s, 600, y, 1100);
  };
  text(name, 130, 100, 900, "#2c1230");
  text(`Block ${height.toLocaleString("en-US")}`, 1010, 96, 900, "#fff6de");
  text(`I stepped in during a ${mood}.`, 1090, 48, 600, "#fff6de");

  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not draw the image"))), "image/png"));
  const file = new File([blob], `footprint-${height}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1_000);
}
