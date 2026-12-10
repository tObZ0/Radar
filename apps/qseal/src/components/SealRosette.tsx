"use client";
/**
 * The Qseal medallion. Every element is derived from the seal itself:
 *
 *   rim       67 teeth, one per hash chain
 *   legends   "QSEAL · POST-QUANTUM" above, the seal's short fingerprint engraved below
 *   chains    67 radial chains of 16 positions. Orange line + dot = the value the signer revealed
 *             (depth d_i); cyan beads beyond it = the steps a verifier hashes to reach the public key.
 *             Checksum chains (the last three) are amber.
 *   core      a guilloché rosette, like banknote security printing, whose petal count, offsets and
 *             rotation come from the fingerprint bytes, so no two seals share a pattern
 *   centre    the Qseal mark
 */
import { useId, useMemo } from "react";
import { LEN, W, fromHex, shortFingerprint } from "@/lib/seal";
import { MarkShapes } from "./SealMark";

const C = 120;
const R0 = 54; // chain start
const R1 = 90; // chain end (public key)
const STEP = (R1 - R0) / (W - 1);
const f = (n: number) => n.toFixed(2);
const at = (a: number, r: number): [number, number] => [C + r * Math.cos(a), C + r * Math.sin(a)];
const angle = (i: number) => (i / LEN) * Math.PI * 2 - Math.PI / 2;

const RIM = Array.from({ length: LEN * 2 }, (_, i) => {
  const [x, y] = at((i / (LEN * 2)) * Math.PI * 2 - Math.PI / 2, i % 2 ? 114.5 : 119);
  return `${f(x)},${f(y)}`;
}).join(" ");

/** Three epitrochoid layers parameterised by fingerprint bytes. */
function guilloche(fp: string): string[] {
  const b = fromHex(fp.padEnd(64, "0").slice(0, 64));
  const n = 7 + (b[0]! % 6); // 7–12 petals
  return [0, 1, 2].map((j) => {
    const d = 0.55 + 0.18 * j + (b[1 + j]! / 255) * 0.12;
    const rot = ((b[4 + j]! / 255) * Math.PI * 2) / n;
    const pts: [number, number][] = [];
    let max = 0;
    for (let i = 0; i <= 600; i++) {
      const t = (i / 600) * Math.PI * 2;
      const x = (n + 1) * Math.cos(t) - d * Math.cos((n + 1) * t);
      const y = (n + 1) * Math.sin(t) - d * Math.sin((n + 1) * t);
      pts.push([x, y]);
      max = Math.max(max, Math.hypot(x, y));
    }
    const s = (44 - j * 6) / max, cr = Math.cos(rot), sr = Math.sin(rot);
    return pts.map(([x, y], i) => `${i ? "L" : "M"}${f(C + (x * cr - y * sr) * s)} ${f(C + (x * sr + y * cr) * s)}`).join("") + "Z";
  });
}

const GUILLOCHE_STYLE = [
  { stroke: "#F7931A", opacity: 0.85 },
  { stroke: "#FFB347", opacity: 0.6 },
  { stroke: "#3BE3F0", opacity: 0.75 },
];

export function SealRosette({
  digits, fingerprint, size = 240, stamp = false, spin = true, className = "",
}: { digits: number[] | null; fingerprint?: string; size?: number; stamp?: boolean; spin?: boolean; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const ids = { rim: `rim${uid}`, face: `face${uid}`, top: `top${uid}`, bot: `bot${uid}`, mark: `mk${uid}` };
  const core = useMemo(() => (fingerprint ? guilloche(fingerprint) : []), [fingerprint]);
  const sealed = !!digits && !!fingerprint;

  return (
    <div className={`relative ${stamp ? "stamp" : ""} ${className}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 240 240" width={size} height={size} role="img" aria-label={fingerprint ? `Qseal ${shortFingerprint(fingerprint)}` : "Unsealed"}>
        <defs>
          <linearGradient id={ids.rim} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F7931A" />
            <stop offset=".6" stopColor="#FFB347" />
            <stop offset="1" stopColor="#3BE3F0" />
          </linearGradient>
          <radialGradient id={ids.face}>
            <stop offset="0" stopColor="#141b25" />
            <stop offset="1" stopColor="#0a0e14" />
          </radialGradient>
          {/* Legend paths sit in the band between the r=95 and r=110 rings. */}
          <path id={ids.top} d={`M ${C - 99} ${C} A 99 99 0 0 1 ${C + 99} ${C}`} />
          <path id={ids.bot} d={`M ${C - 106} ${C} A 106 106 0 0 0 ${C + 106} ${C}`} />
        </defs>

        {stamp && <circle cx={C} cy={C} r="112" fill="none" stroke="#3BE3F0" strokeWidth="2" className="ripple" />}

        {/* rim and face */}
        <polygon points={RIM} fill={`url(#${ids.rim})`} opacity={sealed ? 1 : 0.35} />
        <circle cx={C} cy={C} r="113" fill={`url(#${ids.face})`} />
        <circle cx={C} cy={C} r="110" fill="none" stroke={`url(#${ids.rim})`} strokeOpacity=".55" strokeWidth=".8" />
        <circle cx={C} cy={C} r="95" fill="none" stroke={`url(#${ids.rim})`} strokeOpacity=".55" strokeWidth=".8" />

        {/* legends */}
        <text fontFamily="ui-monospace, Menlo, monospace" fontSize="9.5" letterSpacing="3.2" fill="#c9d2df" textAnchor="middle">
          <textPath href={`#${ids.top}`} startOffset="50%">QSEAL · POST-QUANTUM</textPath>
        </text>
        <text fontFamily="ui-monospace, Menlo, monospace" fontSize="9" letterSpacing="1.6" fill={sealed ? "#F7931A" : "#8b96a8"} textAnchor="middle">
          <textPath href={`#${ids.bot}`} startOffset="50%">{fingerprint ? shortFingerprint(fingerprint) : "AWAITING SEAL"}</textPath>
        </text>
        {[Math.PI, 0].map((a) => {
          const [x, y] = at(a, 102.5);
          return <rect key={a} x={f(x - 2.4)} y={f(y - 2.4)} width="4.8" height="4.8" transform={`rotate(45 ${f(x)} ${f(y)})`} fill="#3BE3F0" />;
        })}

        {/* chains */}
        {Array.from({ length: LEN }, (_, i) => {
          const a = angle(i);
          if (!sealed) {
            const [x, y] = at(a, R0 + ((i * 7) % W) * STEP);
            return <circle key={i} cx={f(x)} cy={f(y)} r="1" fill="#1e2632" className="pulse-dot" style={{ animationDelay: `${(i % 11) * 110}ms` }} />;
          }
          const d = digits![i]!;
          const col = i >= LEN - 3 ? "#FFC278" : "#F7931A";
          const [x0, y0] = at(a, R0), [x1, y1] = at(a, R0 + d * STEP);
          const delay = 150 + i * 9;
          return (
            <g key={i}>
              {d > 0 && (
                <line
                  x1={f(x0)} y1={f(y0)} x2={f(x1)} y2={f(y1)} stroke={col} strokeWidth="1.7" strokeLinecap="round"
                  className="spoke" style={{ ["--len" as string]: d * STEP, animationDelay: `${delay}ms` } as React.CSSProperties}
                />
              )}
              <circle cx={f(x1)} cy={f(y1)} r="1.7" fill={col} className="bead" style={{ animationDelay: `${delay + 250}ms` }} />
              <g className="bead" style={{ animationDelay: `${delay + 450}ms` }}>
                {Array.from({ length: W - 1 - d }, (_, k) => {
                  const step = d + 1 + k;
                  const [x, y] = at(a, R0 + step * STEP);
                  return <circle key={k} cx={f(x)} cy={f(y)} r=".75" fill="#3BE3F0" fillOpacity={0.25 + 0.5 * (step / W)} />;
                })}
              </g>
            </g>
          );
        })}

        {/* guilloché core */}
        <circle cx={C} cy={C} r="48" fill="#07090c" stroke="#1e2632" />
        <g className={spin ? "spin-slow" : ""}>
          {core.map((d, j) => (
            <path
              key={j} d={d} pathLength={1} fill="none" stroke={GUILLOCHE_STYLE[j]!.stroke} strokeOpacity={GUILLOCHE_STYLE[j]!.opacity}
              strokeWidth=".6" className="guil" style={{ animationDelay: `${200 + j * 220}ms` }}
            />
          ))}
        </g>

        {/* centre mark */}
        <circle cx={C} cy={C} r="15.5" fill="#07090c" />
        <g transform={`translate(${C - 11} ${C - 11}) scale(.6875)`} opacity={sealed ? 1 : 0.5}>
          <MarkShapes gid={ids.mark} />
        </g>
      </svg>
    </div>
  );
}
