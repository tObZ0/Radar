"use client";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import { api, qs } from "@/lib/client";
import { amount, int, short } from "@/lib/format";
import type { FlowGraph } from "@/lib/types";
import { RuneLink, TxLink, WalletLink } from "../entities";
import { Button, Card, Empty, ErrorState, Input, PageHeader, Segmented, Skeleton, Stat } from "../ui";

type N = FlowGraph["nodes"][number] & SimulationNodeDatum & { r: number };
type E = SimulationLinkDatum<N> & { amount: string; txs: string[]; w: number; runeId: string };

const COLORS = { wallet: "#6e6c67", mint: "#338ced", burn: "#00a888", selected: "#ddb65c" };

export function FlowView() {
  const sp = useSearchParams();
  const router = useRouter();
  const rune = sp.get("rune") ?? "";
  const address = sp.get("address") ?? "";
  const hours = (sp.get("hours") ?? "24") as "6" | "24" | "72" | "168";
  const [mode, setMode] = useState<"rune" | "address">(address ? "address" : "rune");
  const [input, setInput] = useState(rune || address);
  const set = (p: Record<string, string>) => router.replace(`/flow${qs({ rune, address, hours, ...p })}`, { scroll: false });
  const enabled = !!(rune || address);
  const q = useQuery({ queryKey: ["flow", rune, address, hours], queryFn: () => api<FlowGraph>(`/api/flow${qs({ rune, address, hours, maxEdges: 120 })}`), enabled });

  return (
    <div className="space-y-4">
      <PageHeader title="Rune Flow" sub="How a rune moves between wallets. Within each transaction, received amounts are attributed to senders in proportion to what each sent. Wallets are addresses, never identities." />
      <Card>
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); const v = input.trim(); if (v) set(mode === "rune" ? { rune: v, address: "" } : { address: v, rune: "" }); }}>
          <Segmented value={mode} onChange={setMode} options={[{ value: "rune", label: "Rune" }, { value: "address", label: "Wallet" }]} />
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder={mode === "rune" ? "Rune name or id, e.g. 840000:3" : "Bitcoin address"} className="max-w-sm" aria-label="Flow subject" />
          <Button variant="primary">Map flows</Button>
          <div className="ml-auto"><Segmented value={hours} onChange={(h) => set({ hours: h })} options={[{ value: "6", label: "6h" }, { value: "24", label: "24h" }, { value: "72", label: "3d" }, { value: "168", label: "7d" }]} /></div>
        </form>
      </Card>
      {!enabled ? <Card><Empty title="Choose a rune or wallet to map">The graph shows the largest wallet-to-wallet movements in the selected window.</Empty></Card>
        : q.isError ? <Card><ErrorState error={q.error} retry={() => q.refetch()} /></Card>
        : !q.data ? <Skeleton className="h-[560px]" />
        : q.data.edges.length === 0 ? <Card><Empty title="No transfers in this window" /></Card>
        : <Graph data={q.data} />}
    </div>
  );
}

function Graph({ data }: { data: FlowGraph }) {
  const div = data.rune?.divisibility ?? 0;
  const sym = data.rune?.symbol ?? null;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 900, h: 560 });
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e!.contentRect.width, h: 560 }));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const { nodes, edges } = useMemo(() => {
    const vol = (n: FlowGraph["nodes"][number]) => Number(n.inflow) + Number(n.outflow);
    const maxV = Math.max(...data.nodes.map(vol), 1);
    const nodes: N[] = data.nodes.map((n) => ({ ...n, r: 5 + 17 * Math.sqrt(vol(n) / maxV) }));
    const maxE = Math.max(...data.edges.map((e) => Number(e.amount)), 1);
    // Resolve endpoints to node objects now, so the first render (before the simulation starts) can read them.
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edges: E[] = data.edges.flatMap((e) => {
      const source = byId.get(e.from), target = byId.get(e.to);
      return source && target ? [{ source, target, amount: e.amount, txs: e.txs, runeId: e.runeId, w: 0.75 + 4 * Math.sqrt(Number(e.amount) / maxE) }] : [];
    });
    return { nodes, edges };
  }, [data]);

  useEffect(() => {
    const sim = forceSimulation<N>(nodes)
      .force("link", forceLink<N, E>(edges).id((d) => d.id).distance(70).strength(0.4))
      .force("charge", forceManyBody().strength(-160))
      .force("center", forceCenter(size.w / 2, size.h / 2))
      .force("collide", forceCollide<N>().radius((d) => d.r + 4))
      .on("tick", () => setTick((t) => t + 1));
    return () => { sim.stop(); };
  }, [nodes, edges, size.w, size.h]);

  const sel = nodes.find((n) => n.id === selected) ?? null;
  const focus = hover ?? selected;
  const touches = (e: E, id: string) => (e.source as N).id === id || (e.target as N).id === id;
  const clamp = (v: number | undefined, lo: number, hi: number) => Math.max(lo, Math.min(hi, v ?? 0));

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <Card title={data.rune ? <RuneLink id={data.rune.id} name={data.rune.spacedName} symbol={sym} /> : "Wallet flows"} sub={`${data.nodes.length} nodes · ${data.edges.length} largest flows · ${data.method}`} bodyClass="px-0 pb-0">
        <div ref={box} className="relative w-full overflow-hidden border-t border-line">
          <svg width={size.w} height={size.h} role="img" aria-label="Rune flow graph">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#4a4a52" /></marker>
            </defs>
            {edges.map((e, i) => {
              const s = e.source as N, t = e.target as N;
              const dim = focus && !touches(e, focus);
              const dx = (t.x ?? 0) - (s.x ?? 0), dy = (t.y ?? 0) - (s.y ?? 0), len = Math.hypot(dx, dy) || 1;
              return (
                <line key={i} x1={clamp(s.x, 0, size.w)} y1={clamp(s.y, 0, size.h)} x2={clamp((t.x ?? 0) - (dx / len) * (t.r + 3), 0, size.w)} y2={clamp((t.y ?? 0) - (dy / len) * (t.r + 3), 0, size.h)}
                  stroke={focus && !dim ? "#8a7442" : "#3a3a41"} strokeOpacity={dim ? 0.15 : 0.9} strokeWidth={e.w} markerEnd="url(#arrow)">
                  <title>{`${s.label === s.id ? short(s.id) : s.label} → ${t.label === t.id ? short(t.id) : t.label}: ${amount(e.amount, div, sym)} in ${e.txs.length} tx`}</title>
                </line>
              );
            })}
            {nodes.map((n) => {
              const dim = focus && focus !== n.id && !edges.some((e) => touches(e, focus) && touches(e, n.id));
              return (
                <g key={n.id} transform={`translate(${clamp(n.x, n.r, size.w - n.r)},${clamp(n.y, n.r, size.h - n.r)})`} className="cursor-pointer" opacity={dim ? 0.25 : 1}
                  onClick={() => setSelected(n.id === selected ? null : n.id)} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}>
                  <circle r={n.r + 6} fill="transparent" />
                  <circle r={n.r} fill={n.id === selected ? COLORS.selected : COLORS[n.kind]} stroke="#141416" strokeWidth={2} />
                  {(n.kind !== "wallet" || n.r > 12 || n.id === focus) && (
                    <text y={n.r + 12} textAnchor="middle" className="pointer-events-none fill-[var(--color-muted)] text-[10px]">{n.kind === "wallet" ? short(n.id, 6, 4) : n.label}</text>
                  )}
                </g>
              );
            })}
          </svg>
          <div className="absolute bottom-3 left-4 flex gap-3 text-[11px] text-muted">
            {(["wallet", "mint", "burn"] as const).map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: COLORS[k] }} />{k === "wallet" ? "Wallet" : k === "mint" ? "Mint / premine source" : "Burn sink"}</span>)}
            <span>· node size = volume · click to inspect</span>
          </div>
        </div>
      </Card>
      <Card title="Inspector">
        {!sel ? <Empty title="Click a node">See its balance, inflows, outflows and the transactions behind each flow.</Empty> : (
          <div className="space-y-4">
            <div>{sel.kind === "wallet" ? <WalletLink owner={sel.id} /> : <span className="text-sm">{sel.label}</span>}</div>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="In (window)" value={amount(sel.inflow, div, sym)} />
              <Stat label="Out (window)" value={amount(sel.outflow, div, sym)} />
              {sel.balance !== null && <Stat label="Balance now" value={amount(sel.balance, div, sym)} />}
            </div>
            {(["in", "out"] as const).map((dir) => {
              const list = edges.filter((e) => (dir === "in" ? (e.target as N).id : (e.source as N).id) === sel.id);
              if (!list.length) return null;
              return (
                <div key={dir}>
                  <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">{dir === "in" ? "Received from" : "Sent to"}</div>
                  <ul className="space-y-2">
                    {list.slice(0, 12).map((e, i) => {
                      const other = dir === "in" ? (e.source as N) : (e.target as N);
                      return (
                        <li key={i} className="text-xs">
                          <div className="flex items-center justify-between gap-2">
                            {other.kind === "wallet" ? <WalletLink owner={other.id} /> : <span className="text-muted">{other.label}</span>}
                            <span className="tnum text-ink">{amount(e.amount, div, sym)}</span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-x-2 text-faint">{e.txs.slice(0, 3).map((t) => <TxLink key={t} txid={t} />)}{e.txs.length > 3 && <span>+{int(e.txs.length - 3)} more</span>}</div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
