"use client";
/**
 * The seal emblem. Each of the 67 spokes is one hash chain of the signature:
 *   orange (from the centre) = steps revealed by the signer (d_i + 1)
 *   faint cyan (to the rim)  = steps a verifier walks to reach the public key
 * So the shape is the signature itself: no two seals look alike.
 */
import { LEN, W } from "@/lib/seal";

const RING_TEXT = "QSEAL · SHA-256 · WINTERNITZ · W=16 · 67 CHAINS · POST-QUANTUM · ";

export function SealRosette({
  digits, fingerprint, size = 240, stamp = false, spin = true, className = "",
}: { digits: number[] | null; fingerprint?: string; size?: number; stamp?: boolean; spin?: boolean; className?: string }) {
  const C = 120, R0 = 40, RMAX = 92;
  const id = fingerprint ? fingerprint.slice(0, 8) : "idle";
  const spokes = Array.from({ length: LEN }, (_, i) => {
    const a = (i / LEN) * Math.PI * 2 - Math.PI / 2;
    const d = digits?.[i];
    const rev = d === undefined ? 0 : R0 + ((d + 1) / W) * (RMAX - R0);
    const pt = (r: number) => [C + Math.cos(a) * r, C + Math.sin(a) * r] as const;
    return { i, d, a, inner: pt(R0), rev: pt(rev), outer: pt(RMAX), len: rev - R0, checksum: i >= LEN - 3 };
  });

  return (
    <div className={`relative ${stamp ? "stamp" : ""} ${className}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 240 240" width={size} height={size} role="img" aria-label={fingerprint ? `Seal emblem for ${fingerprint.slice(0, 16)}` : "Seal emblem"}>
        <defs>
          <path id={`ring-${id}`} d="M120,120 m-106,0 a106,106 0 1,1 212,0 a106,106 0 1,1 -212,0" />
          <radialGradient id={`core-${id}`}>
            <stop offset="0" stopColor="#f7931a" stopOpacity=".28" />
            <stop offset="1" stopColor="#f7931a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`rim-${id}`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#f7931a" />
            <stop offset="1" stopColor="#3be3f0" />
          </linearGradient>
        </defs>

        {stamp && <circle cx={C} cy={C} r="100" fill="none" stroke="#3be3f0" strokeWidth="2" className="ripple" />}

        {/* rim + rotating legend */}
        <circle cx={C} cy={C} r="116" fill="none" stroke={`url(#rim-${id})`} strokeOpacity=".5" strokeWidth="1" />
        <circle cx={C} cy={C} r="98" fill="none" stroke="#1e2632" strokeWidth="1" />
        <g className={spin ? "spin-slow" : ""}>
          <text fontFamily="ui-monospace, Menlo, monospace" fontSize="8.2" letterSpacing="2.2" fill="#8b96a8">
            <textPath href={`#ring-${id}`}>{RING_TEXT}</textPath>
          </text>
        </g>

        <circle cx={C} cy={C} r={RMAX} fill={`url(#core-${id})`} />

        {/* spokes */}
        {spokes.map((s) => (
          <g key={s.i}>
            <line x1={s.inner[0]} y1={s.inner[1]} x2={s.outer[0]} y2={s.outer[1]} stroke={digits ? "#3be3f0" : "#1e2632"} strokeOpacity={digits ? 0.28 : 1} strokeWidth="2" strokeLinecap="round" className={digits ? "" : "pulse-dot"} style={digits ? undefined : { animationDelay: `${(s.i % 11) * 110}ms` }} />
            {digits && (
              <line
                x1={s.inner[0]} y1={s.inner[1]} x2={s.rev[0]} y2={s.rev[1]}
                stroke={s.checksum ? "#ffc278" : "#f7931a"} strokeWidth="2.4" strokeLinecap="round"
                className="spoke"
                style={{ ["--len" as string]: s.len, animationDelay: `${150 + s.i * 9}ms` } as React.CSSProperties}
              />
            )}
          </g>
        ))}

        {/* core */}
        <circle cx={C} cy={C} r={R0 - 6} fill="#0d1117" stroke="#1e2632" />
        {fingerprint ? (
          <>
            <text x={C} y={C - 6} textAnchor="middle" fontFamily="ui-monospace, Menlo, monospace" fontSize="8" fill="#8b96a8" letterSpacing="1.5">QS1</text>
            <text x={C} y={C + 10} textAnchor="middle" fontFamily="ui-monospace, Menlo, monospace" fontSize="14" fontWeight="600" fill="#f7931a">
              {fingerprint.slice(0, 4).toUpperCase()}
            </text>
          </>
        ) : (
          <text x={C} y={C + 4} textAnchor="middle" fontFamily="ui-monospace, Menlo, monospace" fontSize="9" fill="#8b96a8" letterSpacing="1.5">UNSEALED</text>
        )}
      </svg>
    </div>
  );
}
