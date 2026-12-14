"use client";
/** Small flecks of wax and gold that burst out when a seal breaks. Decorative only. */
const FLECKS = Array.from({ length: 26 }, (_, i) => {
  const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2;
  const d = 90 + ((i * 37) % 120);
  return { dx: Math.cos(a) * d, dy: Math.sin(a) * d - 40, r: (i * 47) % 360, s: 4 + (i % 4) * 2, c: i % 3 === 0 ? "#cfa86a" : i % 3 === 1 ? "#a12a2a" : "#d0473f", delay: (i % 5) * 30 };
});
export function Flecks() {
  return (
    <div className="pointer-events-none absolute left-1/2 top-[38%] z-30" aria-hidden>
      {FLECKS.map((f, i) => (
        <span key={i} className="fleck absolute block rounded-[1px]"
          style={{ width: f.s, height: f.s * 0.6, background: f.c, animationDelay: `${120 + f.delay}ms`, ["--dx" as string]: `${f.dx}px`, ["--dy" as string]: `${f.dy}px`, ["--r" as string]: `${f.r}deg` }} />
      ))}
    </div>
  );
}
