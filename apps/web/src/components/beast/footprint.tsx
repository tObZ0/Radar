/** The mark: a footprint built from square blocks, one toe in Bitcoin orange. Mirrors public/brand/beast-mark.svg. */
export const FOOT = ["M0 2h3v4h-3z", "M4 0h4v4h-4z", "M4 5h4v2h2v3h-1v2h-6v-2h-1v-3h2z"];
export const TOE = "M9 2h3v4h-3z";

export function Footprint({ toe = "#f7931a", ...p }: React.SVGProps<SVGSVGElement> & { toe?: string }) {
  return (
    <svg viewBox="0 0 12 12" fill="currentColor" shapeRendering="crispEdges" aria-hidden {...p}>
      {FOOT.map((d) => <path key={d} d={d} />)}
      <path d={TOE} fill={toe} />
    </svg>
  );
}
