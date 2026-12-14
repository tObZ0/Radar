/**
 * The wax seal: an irregular disc of wax with a pressed ring and an italic S.
 * It is drawn twice, clipped along a jagged crack, so it can break into two halves
 * (the parent `.env[data-open]` drives that in CSS).
 */
import { useId } from "react";

function blob(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  const n = 96;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r + 2.6 * Math.sin(5 * a) + 1.8 * Math.sin(9 * a + 1.3) + 1.2 * Math.sin(14 * a + 2.1) + (Math.sin(3 * a + 0.4) > 0.85 ? 3 : 0);
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(2)},${(cy + rr * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}
const BLOB = blob(60, 60, 50);
const CRACK = "M58 0 L63 18 L55 31 L64 46 L54 60 L66 74 L57 88 L63 104 L58 120";

const WAX = {
  wax: { hi: "#d0473f", mid: "#a12a2a", lo: "#5e1517", press: "#b3332f", pressLo: "#7a1d1f", dark: "#4a1012", glint: "#e0665c", rim: "#3d0d0f" },
  gold: { hi: "#f6dc98", mid: "#d1a85c", lo: "#7c5622", press: "#d9b268", pressLo: "#9c7334", dark: "#5a3c12", glint: "#fff0c4", rim: "#4a300c" },
} as const;

export function WaxSeal({ size = 120, letter = "S", className, tone = "wax" }: { size?: number; letter?: string; className?: string; tone?: keyof typeof WAX }) {
  const id = useId().replace(/:/g, "");
  const c = WAX[tone];
  const face = (
    <>
      <path d={BLOB} fill={`url(#wax-${id})`} />
      <path d={BLOB} fill="none" stroke={c.rim} strokeOpacity=".5" strokeWidth="1" />
      <circle cx="60" cy="60" r="37" fill={`url(#press-${id})`} />
      <circle cx="60" cy="60" r="37" fill="none" stroke={c.dark} strokeWidth="2.2" />
      <circle cx="60.6" cy="60.8" r="37" fill="none" stroke={c.glint} strokeOpacity=".35" strokeWidth="1" />
      {Array.from({ length: 28 }, (_, i) => {
        const a = (i / 28) * Math.PI * 2;
        return <circle key={i} cx={60 + 31 * Math.cos(a)} cy={60 + 31 * Math.sin(a)} r="1.25" fill={c.dark} opacity=".8" />;
      })}
      <text x="61" y="76" textAnchor="middle" fontFamily="var(--font-serif)" fontStyle="italic" fontSize="50" fill={c.glint} fillOpacity=".35">{letter}</text>
      <text x="60" y="75" textAnchor="middle" fontFamily="var(--font-serif)" fontStyle="italic" fontSize="50" fill={c.dark}>{letter}</text>
      <ellipse cx="44" cy="34" rx="16" ry="7" transform="rotate(-30 44 34)" fill="#fff" opacity=".13" />
    </>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} aria-hidden>
      <defs>
        <radialGradient id={`wax-${id}`} cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor={c.hi} />
          <stop offset=".55" stopColor={c.mid} />
          <stop offset="1" stopColor={c.lo} />
        </radialGradient>
        <radialGradient id={`press-${id}`} cx="58%" cy="62%" r="60%">
          <stop offset="0" stopColor={c.press} />
          <stop offset="1" stopColor={c.pressLo} />
        </radialGradient>
        <clipPath id={`l-${id}`}><path d={`${CRACK} L0 120 L0 0 Z`} /></clipPath>
        <clipPath id={`r-${id}`}><path d={`${CRACK} L120 120 L120 0 Z`} /></clipPath>
        <filter id={`sh-${id}`} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#000" floodOpacity=".45" />
        </filter>
      </defs>
      <g filter={`url(#sh-${id})`}>
        <g className="seal-half seal-l" style={{ transformOrigin: "40px 70px", transformBox: "view-box" }} clipPath={`url(#l-${id})`}>{face}</g>
        <g className="seal-half seal-r" style={{ transformOrigin: "80px 70px", transformBox: "view-box" }} clipPath={`url(#r-${id})`}>{face}</g>
      </g>
    </svg>
  );
}

/** The brand mark: the seal at small sizes, no crack. */
export function SealMark({ size = 28 }: { size?: number }) {
  return <WaxSeal size={size} />;
}
