/** Share cards (1200×630) shown when a Sealpay link is posted in chats or on X. Rendered at build time. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

const font = (pkg: string, file: string) => readFile(join(process.cwd(), "node_modules/@fontsource", pkg, "files", file));

function blob(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const rr = r + 2.6 * Math.sin(5 * a) + 1.8 * Math.sin(9 * a + 1.3) + 1.2 * Math.sin(14 * a + 2.1);
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

export async function shareCard({ eyebrow, title, accent, sub }: { eyebrow: string; title: string; accent: string; sub: string }) {
  const [serif, serifItalic, mono] = await Promise.all([
    font("instrument-serif", "instrument-serif-latin-400-normal.woff"),
    font("instrument-serif", "instrument-serif-latin-400-italic.woff"),
    font("geist-mono", "geist-mono-latin-500-normal.woff"),
  ]);
  const EW = 470, EH = 292;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0d0b0a", color: "#f3ece0", padding: 72, position: "relative" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 560 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width="40" height="40" viewBox="0 0 120 120"><path d={blob(60, 60, 50)} fill="#a12a2a" /><circle cx="60" cy="60" r="36" fill="#8c2324" stroke="#5e1517" strokeWidth="3" /></svg>
            <div style={{ fontFamily: "Serif", fontSize: 40 }}>Sealpay</div>
          </div>
          <div style={{ fontFamily: "Mono", fontSize: 18, letterSpacing: 4, color: "#7d7368", marginTop: 70, textTransform: "uppercase" }}>{eyebrow}</div>
          <div style={{ display: "flex", flexDirection: "column", fontFamily: "Serif", fontSize: 92, lineHeight: 0.95, marginTop: 22, letterSpacing: -1.5 }}>
            <span>{title}</span>
            <span style={{ fontFamily: "SerifItalic", color: "#d0473f" }}>{accent}</span>
          </div>
          <div style={{ fontFamily: "Mono", fontSize: 19, color: "#b3a99b", marginTop: 34, letterSpacing: 1 }}>{sub}</div>
        </div>
        {/* the envelope */}
        <div style={{ position: "absolute", right: 70, top: 170, width: EW, height: EH, display: "flex" }}>
          <svg width={EW} height={EH} viewBox="0 0 100 62">
            <rect x="0" y="0" width="100" height="62" rx="1.8" fill="#e2d5bf" />
            <path d="M0 0 L49 35 L0 62 Z" fill="#e6dac4" />
            <path d="M100 0 L51 35 L100 62 Z" fill="#e6dac4" />
            <path d="M0 62 L50 30 L100 62 Z" fill="#efe5d3" />
            <path d="M0 0 L100 0 L52 36 Q50 37.4 48 36 Z" fill="#eadfca" />
            <path d="M0 0 L48 36 Q50 37.4 52 36 L100 0" fill="none" stroke="#bba985" strokeWidth=".3" />
            <g transform="translate(39.5 26) scale(.175)">
              <path d={blob(60, 60, 50)} fill="#a12a2a" />
              <circle cx="60" cy="60" r="37" fill="#8c2324" stroke="#4a1012" strokeWidth="2.2" />
              <ellipse cx="44" cy="34" rx="16" ry="7" transform="rotate(-30 44 34)" fill="#ffffff" fillOpacity=".15" />
            </g>
          </svg>
          <div style={{ position: "absolute", left: EW / 2 - 14, top: EH * 0.505 - 8, fontFamily: "SerifItalic", fontSize: 42, color: "#4a1012" }}>S</div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Serif", data: serif, weight: 400, style: "normal" },
        { name: "SerifItalic", data: serifItalic, weight: 400, style: "italic" },
        { name: "Mono", data: mono, weight: 500, style: "normal" },
      ],
    },
  );
}
