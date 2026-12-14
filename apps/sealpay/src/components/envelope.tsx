"use client";
/**
 * A paper envelope in 3D. The back (flap + wax seal) and front (address + stamp) are two
 * faces of one card; `side` flips it, `sealed` stamps the seal down, `open` cracks the seal,
 * lifts the flap and slides the letter out. Pointer movement tilts it slightly.
 */
import { type ReactNode, useRef } from "react";
import { WaxSeal } from "./seal";

export type EnvelopeProps = {
  width?: number;
  side?: "back" | "front";
  sealed?: boolean;
  open?: boolean;
  to?: string;
  from?: string;
  stamp?: string;
  letter?: ReactNode;
  onSealClick?: () => void;
  sealHint?: string;
  tilt?: boolean;
  /** "red" is the red packet: red paper, gold seal. */
  tone?: "paper" | "red";
};

const TONES = {
  paper: { inside: "#d3c3a8", side: "#e6dac4", bottom: "#efe5d3", edge: "#c9b797", crease: "#cdbb9c", flap: "#eadfca", flapEdge: "#bba985",
    front: "#efe5d3", ink: "#2a211b", label: "#8a7a66", rule: "#cdbb9c", rule2: "#ddcfb6" },
  red: { inside: "#5c1515", side: "#9a2422", bottom: "#a82a27", edge: "#6e1a1a", crease: "#7a1d1c", flap: "#b0302c", flapEdge: "#741b1b",
    front: "#a82a27", ink: "#f4dca4", label: "#e8c98a", rule: "#d8b46a88", rule2: "#d8b46a55" },
} as const;

function Grain({ id }: { id: string }) {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full rounded-[inherit]" aria-hidden>
      <filter id={id}>
        <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch" />
        <feColorMatrix values="0 0 0 0 .35  0 0 0 0 .27  0 0 0 0 .18  0 0 0 .55 0" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#${id})`} opacity=".22" />
    </svg>
  );
}

export function Envelope({
  width = 520, side = "back", sealed = true, open = false, to, from, stamp = "SOL", letter, onSealClick, sealHint, tilt = true, tone = "paper",
}: EnvelopeProps) {
  const c = TONES[tone];
  const h = Math.round(width * 0.62);
  const seal = Math.round(width * 0.21);
  const tiltRef = useRef<HTMLDivElement>(null);

  const move = (e: React.PointerEvent) => {
    if (!tilt || !tiltRef.current) return;
    const r = tiltRef.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    tiltRef.current.style.transform = `rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg)`;
  };
  const leave = () => { if (tiltRef.current) tiltRef.current.style.transform = ""; };

  return (
    <div className="env-scene select-none" style={{ width, height: h }} onPointerMove={move} onPointerLeave={leave}>
      <div ref={tiltRef} style={{ width, height: h, transformStyle: "preserve-3d", transition: "transform 200ms ease-out" }}>
        <div className="env" data-open={open} data-sealed={sealed}
          style={{ width, height: h, transform: side === "front" ? "rotateY(180deg)" : "rotateY(0deg)" }}>

          {/* ---------- back: inside panel, letter, pocket, flap, seal ---------- */}
          {/* No CSS filter on this face: a filter flattens 3D, and the letter must pass in front of the flap. */}
          <div className="env-face">
            <div className="absolute inset-0 rounded-[10px] shadow-[0_30px_60px_rgba(0,0,0,.55)]" style={{ background: c.inside }} />
            <div className="env-letter absolute rounded-[6px] bg-[#f8f2e6] text-paper-ink shadow-[0_2px_10px_rgba(0,0,0,.18)]"
              style={{ left: "6%", right: "6%", top: "5%", height: "90%", containerType: "inline-size" }}>
              <Grain id="g-letter" />
              <div className="relative h-full">{letter}</div>
            </div>
            <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 62" preserveAspectRatio="none" style={{ transform: "translateZ(1px)" }} aria-hidden>
              <path d="M0 0 L49 35 L0 62 Z" fill={c.side} />
              <path d="M100 0 L51 35 L100 62 Z" fill={c.side} />
              <path d="M0 62 L50 30 L100 62 Z" fill={c.bottom} />
              <path d="M0 62 L50 30 L100 62" fill="none" stroke={c.edge} strokeWidth=".25" />
              <path d="M0 0 L49 35 M100 0 L51 35" fill="none" stroke={c.crease} strokeWidth=".2" />
            </svg>
            <div className="env-flap absolute inset-x-0 top-0" style={{ height: "60%" }}>
              <svg className="h-full w-full" viewBox="0 0 100 37" preserveAspectRatio="none" aria-hidden>
                <path d="M0 0 L100 0 L52 36 Q50 37.4 48 36 Z" fill={c.flap} />
                <path d="M0 0 L48 36 Q50 37.4 52 36 L100 0" fill="none" stroke={c.flapEdge} strokeWidth=".3" />
              </svg>
            </div>
            <button type="button" onClick={onSealClick} disabled={!onSealClick} aria-label={sealHint ?? "Wax seal"}
              className="env-seal absolute left-1/2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brass enabled:cursor-pointer"
              style={{ top: `calc(60% - ${seal * 0.62}px)`, marginLeft: -seal / 2, width: seal, height: seal }}>
              <WaxSeal size={seal} tone={tone === "red" ? "gold" : "wax"} />
            </button>
          </div>

          {/* ---------- front: address side ---------- */}
          <div className="env-face env-front overflow-hidden rounded-[10px]" style={{ boxShadow: "0 30px 60px rgba(0,0,0,.55)", background: c.front, color: c.ink }}>
            <Grain id="g-front" />
            <div className="relative h-full" style={{ padding: width * 0.06 }}>
              <div className="font-mono uppercase tracking-[.18em]" style={{ fontSize: Math.max(9, width * 0.019), color: c.label }}>
                From {from ? <span className="normal-case tracking-normal" style={{ color: c.ink }}>{from}</span> : "a friend"}
              </div>
              <Stamp asset={stamp} size={width * 0.17} />
              <div className="absolute" style={{ left: width * 0.14, right: width * 0.08, top: h * 0.46 }}>
                <div className="font-mono uppercase tracking-[.18em]" style={{ fontSize: Math.max(9, width * 0.019), color: c.label }}>To</div>
                <div className="truncate font-serif italic leading-tight" style={{ fontSize: width * 0.068 }}>{to || "someone special"}</div>
                <div className="mt-2 border-b" style={{ borderColor: c.rule }} />
                <div className="mt-5 border-b" style={{ width: "70%", borderColor: c.rule2 }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stamp({ asset, size }: { asset: string; size: number }) {
  const W = 100, H = 120, r = 3.2, step = 10;
  const holes: string[] = [];
  for (let x = 0; x <= W; x += step) holes.push(`M${x - r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, `M${x - r} ${H}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`);
  for (let y = step; y < H; y += step) holes.push(`M${-r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, `M${W - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`);
  return (
    <div className="absolute" style={{ right: size * 0.3, top: size * 0.28, width: size, height: size * 1.2 }}>
      {/* postmark, half over the stamp */}
      <svg width={size * 1.5} height={size * 1.1} viewBox="0 0 150 110" className="absolute" style={{ left: -size * 1.05, top: size * 0.12 }} aria-hidden>
        <g fill="none" stroke="#7a6a58" strokeOpacity=".5" strokeWidth="2">
          <circle cx="52" cy="55" r="40" />
          <circle cx="52" cy="55" r="32" strokeOpacity=".3" />
          {[0, 1, 2, 3].map((i) => <path key={i} d={`M94 ${34 + i * 14} q14 -7 28 0 t28 0`} />)}
        </g>
        <text x="52" y="52" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="10" fill="#7a6a58" opacity=".75" letterSpacing="1.5">SEALED</text>
        <text x="52" y="66" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="10" fill="#7a6a58" opacity=".75" letterSpacing="1.5">ON-CHAIN</text>
      </svg>
      <svg width={size} height={size * 1.2} viewBox={`-2 -2 ${W + 4} ${H + 4}`} className="absolute inset-0" style={{ filter: "drop-shadow(0 1px 1.5px rgba(0,0,0,.25))" }} aria-hidden>
        <defs>
          <mask id={`perf-${asset}`}>
            <rect x="-2" y="-2" width={W + 4} height={H + 4} fill="#fff" />
            <path d={holes.join("")} fill="#000" />
          </mask>
        </defs>
        <g mask={`url(#perf-${asset})`}>
          <rect x="0" y="0" width={W} height={H} fill="#f8f2e6" />
          <rect x="8" y="8" width={W - 16} height={H - 16} fill="#a12a2a" />
          <rect x="11" y="11" width={W - 22} height={H - 22} fill="none" stroke="#efe5d3" strokeOpacity=".35" strokeWidth="1" />
          <text x={W / 2} y="26" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="8.5" letterSpacing="2" fill="#efe5d3">SEALPAY</text>
          <g transform={`translate(${W / 2 - 15} 40)`} fill="none" stroke="#efe5d3"><path d="M15 0 L30 16 L15 32 L0 16 Z" strokeWidth="1.6" /><path d="M15 8 L22 16 L15 24 L8 16 Z" fill="#efe5d3" stroke="none" opacity=".9" /></g>
          <text x={W / 2} y={H - 18} textAnchor="middle" fontFamily="var(--font-serif)" fontStyle="italic" fontSize="24" fill="#efe5d3">{asset}</text>
        </g>
      </svg>
    </div>
  );
}
