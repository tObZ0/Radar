import type { Mood } from "@/lib/beast/life";

const U = 12;
const R = ({ x, y, w, h, className }: { x: number; y: number; w: number; h: number; className?: string }) => <rect x={x * U} y={y * U} width={w * U} height={h * U} className={className} />;

/** Plates run from shoulder to hip; more feasts fill more of them. */
const PLATES = [[20, 4], [17, 3], [14, 3], [11, 4], [8, 5], [5, 7]] as const;

function Leg({ x, far, phase }: { x: number; far?: boolean; phase: "a" | "b" }) {
  return (
    <g className={`beast-leg beast-leg-${phase} ${far ? "fill-[var(--hide-far)]" : "fill-[var(--hide)]"}`} style={{ transformOrigin: `${(x + 2) * U}px ${15 * U}px` }}>
      <R x={x} y={14} w={4} h={7} />
      <R x={x - 0.5} y={20} w={6} h={2} />
      {!far && [0, 2, 4].map((t) => <R key={t} x={x + t} y={21} w={1.25} h={1} className={t === 4 && phase === "a" ? "fill-[var(--toe)]" : "fill-[var(--claw)]"} />)}
    </g>
  );
}

/** Side view, walking right, drawn on a 40 × 22 block grid. */
export function Beast({ mood, armour, label }: { mood: Mood; armour: number; label: string }) {
  const belly = mood === "feast" ? 3 : mood === "famine" ? 0 : 1.5;
  return (
    <svg viewBox="0 0 528 264" className={`beast beast-${mood} h-auto w-full overflow-visible`} shapeRendering="crispEdges" role="img" aria-label={label}>
      <Leg x={8} far phase="b" />
      <Leg x={21} far phase="a" />
      <g className="beast-body fill-[var(--hide)]">
        <g className="beast-tail">
          <R x={2} y={10} w={4} h={3} />
          <R x={0} y={12} w={3} h={2} />
          <R x={-2} y={13} w={2} h={1} />
        </g>
        {PLATES.slice(0, armour).map(([x, y]) => (
          <g key={x} className="fill-[var(--plate)]">
            <R x={x} y={y} w={2.5} h={4} />
            <R x={x + 0.75} y={y - 1} w={1} h={1} />
          </g>
        ))}
        <R x={5} y={9} w={21} h={7} />
        <R x={8} y={7} w={15} h={3} />
        <R x={12} y={6} w={9} h={2} />
        {belly > 0 && <R x={11} y={15} w={11} h={belly} className="fill-[var(--belly)]" />}
        {mood === "famine" && [12, 15, 18].map((x) => <R key={x} x={x} y={10} w={0.75} h={5} className="fill-[var(--hide-far)]" />)}
        <g className="beast-head">
          <R x={24} y={6} w={5} h={8} />
          <R x={28} y={4} w={10} h={6} />
          <R x={29} y={2.5} w={2} h={2} />
          <R x={33} y={5.5} w={2.5} h={mood === "famine" ? 1 : 2.5} className="fill-[var(--eye)]" />
          <R x={34.25} y={mood === "famine" ? 5.5 : 6.25} w={1.25} h={1} className="fill-[var(--hide-far)]" />
          {[31, 33, 35].map((x) => <R key={x} x={x} y={10} w={1} h={1} className="fill-[var(--eye)]" />)}
          <g className="beast-jaw" style={{ transformOrigin: `${28 * U}px ${11 * U}px` }}>
            <R x={28} y={11} w={8.5} h={2.5} />
            {[32, 34].map((x) => <R key={x} x={x} y={10} w={1} h={1} className="fill-[var(--eye)]" />)}
          </g>
        </g>
      </g>
      <Leg x={5} phase="a" />
      <Leg x={18} phase="b" />
      <g className="beast-food fill-[var(--toe)]">
        <R x={39} y={9.5} w={1.5} h={1.5} />
      </g>
    </svg>
  );
}
