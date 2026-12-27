import { useId, useMemo } from "react";
import { growPlant, PLANT_WIDTH } from "@/lib/plant";
import type { Kind } from "@/lib/math";

export const FIELD: Record<Kind, string> = { taxfree: "bg-field-green", taxed: "bg-field-plum", fair: "bg-field-blue" };
const leafPath = (l: number) => `M0 0Q${l * 0.4} ${-l * 0.42} ${l} 0Q${l * 0.4} ${l * 0.42} 0 0Z`;
const petal = (s: number) => `M0 0L${s * 0.5} ${-s * 0.62}L0 ${-s * 1.3}L${-s * 0.5} ${-s * 0.62}Z`;

/** A launch drawn as a plant on its trellis. Decorative: the same facts are always given as text nearby. */
export function Plant({ seed, kind, progress, bloom = false, rows = 14, wilt = false, animate = false, rail = false, className = "" }: { seed: string; kind: Kind; progress: number; bloom?: boolean; rows?: number; wilt?: boolean; animate?: boolean; rail?: boolean; className?: string }) {
  const id = useId();
  const p = useMemo(() => growPlant(seed, kind, progress, bloom, rows), [seed, kind, progress, bloom, rows]);
  const pop = (step: number) => (animate ? { animation: "sprout .5s backwards", animationDelay: `${Math.round(200 + (step / rows) * 1100)}ms` } : undefined);
  const drop = (y: number, drift: number) => ({ "--fall": `${(p.height - y - 2).toFixed(1)}px`, "--drift": `${((drift - 0.5) * 34).toFixed(1)}px`, "--turn": `${Math.round((drift - 0.5) * 300)}deg`, transitionDelay: wilt ? `${Math.round(drift * 350)}ms` : "0ms" }) as React.CSSProperties;
  return (
    <svg viewBox={`0 0 ${PLANT_WIDTH} ${p.height}`} preserveAspectRatio="xMidYMax meet" overflow="visible" aria-hidden className={`plant ${wilt ? "plant-wilt" : ""} ${className}`}>
      <defs><pattern id={id} width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0L20 20M20 0L0 20" stroke="var(--plant-grid)" strokeWidth=".6" /></pattern></defs>
      <rect x="-600" y={-600} width="1320" height={p.height + 800} fill={`url(#${id})`} />
      {rail && <path d="M-600 0H720" stroke="var(--plant-bloom)" strokeWidth="1.2" />}
      {p.stems.map((s, i) => <path key={i} d={s.d} pathLength={1} className="plant-stem" strokeWidth={s.main ? 2.1 : 1.4} style={animate ? { strokeDasharray: 1, animation: `climb ${s.main ? 1.5 : 0.6}s ${s.main ? 0 : 0.2 + (s.step / rows) * 1.1}s backwards ease-out` } : undefined} />)}
      {p.leaves.map((l, i) => <g key={i} transform={`translate(${l.at[0].toFixed(2)} ${l.at[1].toFixed(2)})`}><g className="plant-drop" style={drop(l.at[1], l.drift)}><g transform={`rotate(${l.angle})`}><path d={leafPath(l.size)} className={i % 3 ? "plant-leaf" : "plant-leaf-2"} style={pop(l.step)} /></g></g></g>)}
      {p.fruits.map((x, i) => <g key={i} transform={`translate(${x.at[0].toFixed(2)} ${x.at[1].toFixed(2)})`}><g className="plant-drop" style={drop(x.at[1], (i * 0.37) % 1)}><circle r="3" fill="var(--plant-fruit)" style={pop(x.step)} /></g></g>)}
      {p.blooms.map((b, i) => <g key={i} transform={`translate(${b.at[0].toFixed(2)} ${b.at[1].toFixed(2)})`}><g className="plant-drop" style={drop(b.at[1], (i * 0.61 + 0.2) % 1)}><g style={pop(b.step)}>{[0, 60, 120, 180, 240, 300].map((a) => <path key={a} d={petal(b.size)} transform={`rotate(${a})`} fill="var(--plant-bloom)" />)}<circle r={b.size * 0.3} fill="var(--plant-fruit)" /></g></g></g>)}
    </svg>
  );
}
