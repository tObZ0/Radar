/**
 * Social share card (Open Graph / Twitter), rendered at build time with
 * next/og. It is purely brand: no numbers appear on it, so a cached preview
 * can never show stale or invented market data.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

const C = {
  bg: "#0e0e10", line: "#25252a", lineStrong: "#323238",
  ink: "#e8e6e1", muted: "#a19e97", faint: "#6e6c67", accent: "#c9a24a",
};

async function fonts() {
  const dir = join(process.cwd(), "src/assets/og");
  const [regular, semibold, mono] = await Promise.all([
    readFile(join(dir, "Geist-Regular.ttf")),
    readFile(join(dir, "Geist-SemiBold.ttf")),
    readFile(join(dir, "GeistMono-Medium.ttf")),
  ]);
  return [
    { name: "Geist", data: regular, weight: 400 as const, style: "normal" as const },
    { name: "Geist", data: semibold, weight: 600 as const, style: "normal" as const },
    { name: "GeistMono", data: mono, weight: 500 as const, style: "normal" as const },
  ];
}

/** An evenly ticked dial (decorative, not data) around the Runecast mark. */
function Dial() {
  const size = 440, c = size / 2, r0 = 168, r1 = 196;
  const ticks = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2 - Math.PI / 2;
    const major = i % 6 === 0;
    const ri = major ? r0 - 10 : r0;
    return (
      <line key={i}
        x1={c + Math.cos(a) * ri} y1={c + Math.sin(a) * ri}
        x2={c + Math.cos(a) * r1} y2={c + Math.sin(a) * r1}
        stroke={major ? C.accent : C.lineStrong} strokeWidth={major ? 3 : 2} strokeLinecap="round" />
    );
  });
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={c} cy={c} r={r1 + 14} fill="none" stroke={C.line} strokeWidth={1.5} />
      {ticks}
      {/* The mark, scaled from its 32×32 viewBox to 240px and centred. */}
      <g transform={`translate(${c - 120} ${c - 120}) scale(7.5)`}>
        <path d="M28.216 11.554A13 13 0 1 1 20.446 3.784" fill="none" stroke={C.accent} strokeWidth={1.8} strokeLinecap="round" />
        <circle cx={25.19} cy={6.81} r={1.9} fill={C.accent} />
        <path d="M12.5 23V9l7 3.5-7 3.5 7.5 7" fill="none" stroke={C.ink} strokeWidth={2.1} strokeLinecap="square" strokeLinejoin="miter" />
      </g>
    </svg>
  );
}

export async function renderOg({ eyebrow, title, sub }: { eyebrow: string[]; title: string[]; sub: string }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: C.bg, fontFamily: "Geist", color: C.ink, padding: "64px 56px 56px 72px" }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width={40} height={40} viewBox="0 0 32 32">
              <path d="M28.216 11.554A13 13 0 1 1 20.446 3.784" fill="none" stroke={C.accent} strokeWidth={1.8} strokeLinecap="round" />
              <circle cx={25.19} cy={6.81} r={1.9} fill={C.accent} />
              <path d="M12.5 23V9l7 3.5-7 3.5 7.5 7" fill="none" stroke={C.ink} strokeWidth={2.1} strokeLinecap="square" strokeLinejoin="miter" />
            </svg>
            <div style={{ fontSize: 32, fontWeight: 600, letterSpacing: "-0.02em" }}>Runecast</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "GeistMono", fontSize: 18, letterSpacing: "0.14em", color: C.accent, marginBottom: 28 }}>
              {eyebrow.join("  •  ").toUpperCase()}
            </div>
            {title.map((line, i) => (
              <div key={i} style={{ fontSize: 68, fontWeight: 600, lineHeight: 1.06, letterSpacing: "-0.03em", color: i === title.length - 1 ? C.muted : C.ink }}>{line}</div>
            ))}
            <div style={{ fontSize: 26, color: C.muted, marginTop: 30, maxWidth: 560, lineHeight: 1.4 }}>{sub}</div>
          </div>
          <div style={{ display: "flex", fontFamily: "GeistMono", fontSize: 16, color: C.faint, letterSpacing: "0.08em" }}>
            READ FROM THE BLOCKS  •  NOTHING ESTIMATED  •  NO KEYS ASKED
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 460 }}>
          <Dial />
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await fonts() },
  );
}
