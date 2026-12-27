const PAIRS = [["#d8ff3e", "#2a1fff"], ["#ff8468", "#2b0f4d"], ["#b9b3ff", "#1a1370"], ["#6ff0c4", "#0f3b56"], ["#2a1fff", "#c9c5ff"], ["#ffd2f0", "#8a1f6b"]];

/** A pattern of quarter circles worked out from a name, used where a project has no image. */
export function Mark({ seed, cols = 2, rows = 2, className }: { seed: string; cols?: number; rows?: number; className?: string }) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const [ink, ground] = PAIRS[(Math.imul(h ^ (h >>> 16), 73244475) >>> 20) % PAIRS.length];
  const next = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = (h + 0x9e3779b9) >>> 0; return h >>> 8; };
  const cells = Array.from({ length: cols * rows }, (_, i) => {
    const x = (i % cols) * 10, y = Math.floor(i / cols) * 10, v = next() % 6;
    if (v === 4) return <circle key={i} cx={x + 5} cy={y + 5} r="5" />;
    if (v === 5) return <path key={i} d={`M${x} ${y}a10 10 0 0 1 10 10a10 10 0 0 1-10-10z`} />;
    return <path key={i} d={[`M${x} ${y}h10a10 10 0 0 1-10 10z`, `M${x + 10} ${y}v10a10 10 0 0 1-10-10z`, `M${x + 10} ${y + 10}h-10a10 10 0 0 1 10-10z`, `M${x} ${y + 10}v-10a10 10 0 0 1 10 10z`][v]} />;
  });
  return <svg viewBox={`0 0 ${cols * 10} ${rows * 10}`} preserveAspectRatio="xMidYMid slice" className={className} style={{ background: ground }} fill={ink} stroke={ink} strokeWidth=".12" aria-hidden>{cells}</svg>;
}
