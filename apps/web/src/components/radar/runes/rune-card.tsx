import * as React from "react";
import { SPACER } from "@radar/runes";

/** Fixed palette: the card is an exported image, so it looks the same in both themes. */
const C = { bg: "#12100d", line: "#3a3128", dim: "#a3937f", fg: "#f3ebdf", glow: "#f2a33a" };
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Five possible branches on a letter's stave; the letter's number (1–26) in binary picks which are drawn. */
const BRANCHES = ["M0 -96 L10 -86", "M0 -96 L-10 -86", "M0 -82 L10 -72", "M0 -82 L-10 -72", "M0 -68 L10 -58"];

/** Every letter becomes a stave with its own strokes, set around a ring, so each name has its own seal. */
function Seal({ spaced, symbol }: { spaced: string; symbol: string }) {
  const letters = [...spaced.replaceAll(SPACER, "")];
  const n = Math.max(letters.length, 1);
  const spacerAfter = new Set<number>();
  let i = 0;
  for (const c of spaced) c === SPACER ? spacerAfter.add(i - 1) : i++;
  const scale = Math.min(1, 9 / n);
  return (
    <g>
      <circle r="108" fill="none" stroke={C.line} />
      <circle r="42" fill="none" stroke={C.line} />
      <g className="rune-seal-spin">
        {letters.map((c, k) => (
          <g key={`${k}${c}`} transform={`rotate(${(360 / n) * k})`}>
            <g className="rune-stave" stroke={C.glow} strokeWidth="3" strokeLinecap="round" fill="none">
              <path d="M0 -50 L0 -100" />
              {BRANCHES.map((d, b) => (c.charCodeAt(0) - 64) & (1 << b) ? <path key={b} d={d} transform={`scale(${scale} 1)`} /> : null)}
            </g>
            {spacerAfter.has(k) && k < letters.length - 1 && <circle cx="0" cy="-108" r="4" fill={C.fg} transform={`rotate(${180 / n})`} />}
          </g>
        ))}
      </g>
      <text textAnchor="middle" dominantBaseline="central" fontSize="44" fill={C.fg}>{symbol}</text>
    </g>
  );
}

export interface RuneCardProps {
  spaced: string;
  symbol: string;
  supply: string;
  perMint: string;
  premine: string;
}

export const RuneCard = React.forwardRef<SVGSVGElement, RuneCardProps>(({ spaced, symbol, supply, perMint, premine }, ref) => {
  const title = spaced || "UNNAMED";
  const fit = (s: string, width: number, max: number) => Math.min(max, width / (Math.max([...s].length, 1) * 0.62));
  const stats: [string, string][] = [["MAX SUPPLY", supply], ["PER MINT", perMint], ["PREMINE", premine]];
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 480" width="800" height="960" role="img" aria-label={`Rune card for ${title}`} className="h-auto w-full rounded-lg" data-testid="rune-card">
      <rect width="400" height="480" fill={C.bg} />
      <g transform="translate(200 158)">
        <Seal spaced={spaced} symbol={symbol} />
      </g>
      <text x="200" y="326" textAnchor="middle" fontFamily={MONO} fontWeight="700" fontSize={fit(title, 352, 30)} fill={C.fg}>{title}</text>
      <line x1="24" x2="376" y1="356" y2="356" stroke={C.line} />
      {stats.map(([k, v], i) => (
        <g key={k} fontFamily={MONO}>
          <text x="24" y={384 + i * 26} fontSize="12" fill={C.dim}>{k}</text>
          <text x="376" y={384 + i * 26} textAnchor="end" fontSize={fit(v, 250, 15)} fill={C.fg}>{v}</text>
        </g>
      ))}
      <text x="200" y="466" textAnchor="middle" fontFamily={MONO} fontSize="10" fill={C.dim}>Design only, not etched · RADAR Rune Forge</text>
    </svg>
  );
});
RuneCard.displayName = "RuneCard";

export async function downloadCard(svg: SVGSVGElement, name: string) {
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1440;
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `${name || "rune"}.png`;
  a.click();
}
