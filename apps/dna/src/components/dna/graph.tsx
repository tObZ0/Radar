"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { forceCollide, forceLink, forceManyBody, forceRadial, forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import type { GraphEdge, GraphNode, RelationshipGraph } from "@radar/dna";
import { cn, fmtUsd, short } from "@/lib/utils";
import { walletHref } from "./bits";

type N = GraphNode & SimulationNodeDatum & { r: number };
type L = SimulationLinkDatum<N> & { e: GraphEdge };

const W = 760;
const H = 520;
const KIND_FILL: Record<GraphNode["kind"], string> = { subject: "#4c8dff", funder: "#9b84ff", counterparty: "#2a2f3b", related: "#1f232c" };

/**
 * Relationship graph. Layout is computed once with d3-force (deterministic: fixed
 * initial positions, fixed tick count) and rendered as SVG. Observed links are
 * solid; inferred links are dashed violet. Clicking a node opens its profile.
 */
export function RelationGraph({ graph, network, showInferred, selected, onSelectEdge }: { graph: RelationshipGraph; network: string; showInferred: boolean; selected: GraphEdge | null; onSelectEdge: (e: GraphEdge | null) => void }) {
  const router = useRouter();
  const [hover, setHover] = useState<N | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const { nodes, links } = useMemo(() => {
    const edges = graph.edges.filter((e) => showInferred || e.basis === "observed");
    const used = new Set(edges.flatMap((e) => [e.source, e.target]));
    const maxTx = Math.max(1, ...graph.nodes.map((n) => n.txCount));
    const nodes: N[] = graph.nodes
      .filter((n) => n.kind === "subject" || used.has(n.id))
      .map((n, i, arr) => {
        const a = (i / arr.length) * Math.PI * 2;
        return { ...n, r: n.kind === "subject" ? 13 : 5 + 7 * Math.sqrt(n.txCount / maxTx), x: n.kind === "subject" ? 0 : Math.cos(a) * 180, y: n.kind === "subject" ? 0 : Math.sin(a) * 180, ...(n.kind === "subject" ? { fx: 0, fy: 0 } : {}) };
      });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const links: L[] = edges.filter((e) => byId.has(e.source) && byId.has(e.target)).map((e) => ({ source: byId.get(e.source)!, target: byId.get(e.target)!, e }));
    forceSimulation(nodes)
      .force("charge", forceManyBody().strength(-160))
      .force("link", forceLink<N, L>(links).distance((l) => 70 + 120 * (1 - l.e.strength)).strength(0.5))
      .force("collide", forceCollide<N>((n) => n.r + 10))
      .force("radial", forceRadial<N>((n) => (n.kind === "subject" ? 0 : n.kind === "related" ? 230 : 150)).strength(0.25))
      .stop()
      .tick(320);
    return { nodes, links };
  }, [graph, showInferred]);

  const pad = 40;
  const xs = nodes.map((n) => n.x ?? 0);
  const ys = nodes.map((n) => n.y ?? 0);
  const x0 = Math.min(...xs) - pad;
  const x1 = Math.max(...xs) + pad;
  const y0 = Math.min(...ys) - pad;
  const y1 = Math.max(...ys) + pad;
  // Never zoom in past 1:1 so labels keep their size on small graphs.
  const vw = Math.max(W, x1 - x0);
  const vh = Math.max(H, y1 - y0);
  const minX = (x0 + x1) / 2 - vw / 2;
  const minY = (y0 + y1) / 2 - vh / 2;
  const hoverIds = hover ? new Set(links.filter((l) => (l.source as N).id === hover.id || (l.target as N).id === hover.id).flatMap((l) => [(l.source as N).id, (l.target as N).id])) : null;

  return (
    <div className="relative">
      <svg ref={svgRef} viewBox={`${minX} ${minY} ${vw} ${vh}`} className="h-[520px] w-full select-none" role="img" aria-label="Wallet relationship graph">
        <defs>
          <marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0,0 L8,4 L0,8 z" fill="#5c6170" />
          </marker>
        </defs>
        {links.map((l, i) => {
          const s = l.source as N;
          const t = l.target as N;
          const inferred = l.e.basis === "inferred";
          const dim = hoverIds && !(hoverIds.has(s.id) && hoverIds.has(t.id));
          const sel = selected && selected.source === l.e.source && selected.target === l.e.target;
          return (
            <g key={i} className="cursor-pointer" onClick={() => onSelectEdge(sel ? null : l.e)}>
              <line x1={s.x} y1={s.y} x2={t.x} y2={t.y} stroke="transparent" strokeWidth={10} />
              <line
                x1={s.x}
                y1={s.y}
                x2={t.x}
                y2={t.y}
                stroke={sel ? "#e7e9ee" : inferred ? "#9b84ff" : "#5c6170"}
                strokeOpacity={dim ? 0.12 : inferred ? 0.75 : 0.85}
                strokeWidth={sel ? 2.2 : 1 + 1.6 * l.e.strength}
                strokeDasharray={inferred ? "4 3" : undefined}
              />
            </g>
          );
        })}
        {nodes.map((n) => {
          const dim = hoverIds && !hoverIds.has(n.id) && hover?.id !== n.id;
          return (
            <g
              key={n.id}
              transform={`translate(${n.x},${n.y})`}
              className={cn(n.kind !== "subject" && "cursor-pointer")}
              opacity={dim ? 0.3 : 1}
              onMouseEnter={() => setHover(n)}
              onMouseLeave={() => setHover(null)}
              onClick={() => n.kind !== "subject" && router.push(walletHref(network, n.id))}
              role={n.kind !== "subject" ? "link" : undefined}
              aria-label={n.kind !== "subject" ? `Open profile of ${n.id}` : undefined}
              tabIndex={n.kind !== "subject" ? 0 : undefined}
              onKeyDown={(e) => e.key === "Enter" && n.kind !== "subject" && router.push(walletHref(network, n.id))}
            >
              <circle r={n.r + 3} fill="#111318" />
              <circle r={n.r} fill={KIND_FILL[n.kind]} stroke={n.kind === "subject" ? "#a9c7ff" : n.expanded ? "#8a8f9d" : "#3a3f4b"} strokeWidth={1.2} />
              {n.kind === "subject" || n.r > 8 || hover?.id === n.id ? (
                <text y={n.r + 12} textAnchor="middle" fontSize={10} fill={n.kind === "subject" ? "#e7e9ee" : "#8a8f9d"} fontFamily="var(--font-mono)">
                  {n.label ?? short(n.id, 4)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      {hover ? (
        <div className="pointer-events-none absolute left-3 top-3 w-64 rounded-md border border-line-strong bg-elevated px-3 py-2 text-[11.5px] shadow-xl">
          <div className="mono text-fg">{short(hover.id, 8)}</div>
          <div className="mt-0.5 text-muted">{hover.kind === "subject" ? "Subject wallet" : hover.kind === "funder" ? "Funding source" : hover.kind === "related" ? "Related (inferred)" : "Direct counterparty"}</div>
          <div className="mt-1.5 grid grid-cols-2 gap-1 text-fg-2">
            <span>Transfers</span>
            <span className="num text-right">{hover.txCount}</span>
            <span>Volume</span>
            <span className="num text-right">{fmtUsd(hover.volumeUsd)}</span>
          </div>
          {hover.kind !== "subject" ? <div className="mt-1.5 text-[10.5px] text-faint">Click to open its Wallet DNA profile</div> : null}
        </div>
      ) : null}
    </div>
  );
}
