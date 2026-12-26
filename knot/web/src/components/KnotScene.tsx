import { useEffect, useRef } from "react";

/*
 * A reef knot tied from two strands: A enters from the left, B from the right.
 * Beads are swap fees. They run along strand A, and one in five changes over to strand B.
 */
const W = 760; // half-length of the visible rope

function strandPath(side: 1 | -1, loose: number) {
  const h = 44 + loose * 8; // half the gap between the two ends
  const H = 116 + loose * 18; // half the height of the loop
  const x = (n: number) => (n + (n > 0 ? loose * 26 : 0)) * side;
  return `M${-W * side},${-h} L${-80 * side},${-h} C${-30 * side},${-h} ${-30 * side},${-H} ${x(40)},${-H}`
    + ` C${x(150)},${-H} ${x(150)},${H} ${x(40)},${H} C${-30 * side},${H} ${-30 * side},${h} ${-80 * side},${h} L${-W * side},${h}`;
}

const TIGHT_A = strandPath(1, 0);
const TIGHT_B = strandPath(-1, 0);
const BEADS = 10;
const LAP_MS = 15_000;
const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

export function KnotScene() {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const root = svg.current!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const as = [...root.querySelectorAll<SVGPathElement>("[data-strand=a]")];
    const bs = [...root.querySelectorAll<SVGPathElement>("[data-strand=b]")];
    const beads = [...root.querySelectorAll<SVGCircleElement>("[data-bead]")];
    const lengthA = as[0].getTotalLength();

    // Where strand A first meets strand B, above the middle of the knot.
    let meetA = 0;
    while (as[0].getPointAtLength(meetA).x < 0) meetA += 2;
    let meetB = 0;
    while (bs[0].getPointAtLength(meetB).x > 0) meetB += 2;

    let frame = 0;
    let start = 0;
    let visible = true;
    let settled = false;

    const draw = (now: number) => {
      start ||= now;
      const t = now - start;
      if (!settled) {
        const drawA = ease(clamp(t / 1100));
        const drawB = ease(clamp((t - 500) / 1500));
        const loose = 1 - ease(clamp((t - 1900) / 800));
        settled = t > 2700;
        for (const [list, side, done] of [[as, 1, drawA], [bs, -1, drawB]] as const) {
          for (const p of list) {
            p.setAttribute("d", strandPath(side, loose));
            p.style.strokeDasharray = settled ? "" : "1";
            p.style.strokeDashoffset = settled ? "" : String(1 - done);
          }
        }
      }
      beads.forEach((bead, i) => {
        const run = (t - 2700) / LAP_MS - i / BEADS;
        if (run < 0) return;
        const crosses = i % 5 === 2;
        const total = crosses ? meetA + meetB : lengthA;
        const s = (run % 1) * lengthA; // same speed for every bead
        const onB = crosses && s > meetA;
        const p = s > total ? undefined
          : onB ? bs[0].getPointAtLength(Math.max(meetB - (s - meetA), 0))
          : as[0].getPointAtLength(s);
        // Out of sight while its strand passes under the other one.
        const under = p && (onB ? p.x > 100 && p.x < 150 : Math.abs(p.x) < 30);
        bead.style.opacity = p && !under ? "1" : "0";
        if (!p) return;
        bead.setAttribute("cx", String(p.x));
        bead.setAttribute("cy", String(p.y));
        bead.setAttribute("class", crosses ? "bead bead-cross" : "bead");
      });
      if (visible) frame = requestAnimationFrame(draw);
    };
    const observer = new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was) frame = requestAnimationFrame(draw);
    });
    observer.observe(root);
    frame = requestAnimationFrame(draw);
    return () => { visible = false; cancelAnimationFrame(frame); observer.disconnect(); };
  }, []);

  const strand = (which: "a" | "b", over = false) => (
    <>
      <path data-strand={which} d={which === "a" ? TIGHT_A : TIGHT_B} pathLength={1} className="rope-edge" clipPath={over ? "url(#knot-over-edge)" : undefined} />
      <path data-strand={which} d={which === "a" ? TIGHT_A : TIGHT_B} pathLength={1} className={`rope rope-${which}`} clipPath={over ? "url(#knot-over)" : undefined} />
      <path data-strand={which} d={which === "a" ? TIGHT_A : TIGHT_B} pathLength={1} className={`rope-shine rope-shine-${which}`} clipPath={over ? "url(#knot-over)" : undefined} />
    </>
  );
  return (
    <svg ref={svg} className="knot-scene" viewBox="-700 -160 1400 320" preserveAspectRatio="xMidYMid slice" role="img"
      aria-label="Two ropes tied together. Fees travel along the first rope, and some cross over to the second.">
      <defs>
        {/* Strand A passes under B in the middle of the knot, and over it at both sides. */}
        <clipPath id="knot-over"><rect x={-W} y="-200" width={W - 58} height="400" /><rect x="58" y="-200" width={W} height="400" /></clipPath>
        {/* Slightly smaller for the outline, so its edge never shows as a seam on the rope. */}
        <clipPath id="knot-over-edge"><rect x={-W} y="-200" width={W - 62} height="400" /><rect x="62" y="-200" width={W} height="400" /></clipPath>
      </defs>
      {strand("a")}
      {strand("b")}
      {strand("a", true)}
      {Array.from({ length: BEADS }, (_, i) => <circle key={i} data-bead r="8" className="bead" style={{ opacity: 0 }} />)}
    </svg>
  );
}
