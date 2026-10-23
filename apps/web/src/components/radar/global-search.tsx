"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Search } from "lucide-react";
import { api, qs } from "@/lib/client/api";
import { cn, shortAddr } from "@/lib/utils";
import { useNetwork } from "./network";
import { ChainBadge } from "./address";

type Result =
  | { kind: "token" | "wallet" | "contract" | "pool"; chain: string; address: string; label: string; detail?: string }
  | { kind: "tx"; chain: string; hash: string; label: string };

export const resultHref = (r: Result) =>
  r.kind === "tx"
    ? `/app/transactions?chain=${r.chain}&hash=${r.hash}`
    : r.kind === "token"
      ? `/app/token/${r.chain}/${r.address}`
      : r.kind === "contract"
        ? `/app/contracts?chain=${r.chain}&address=${r.address}`
        : r.kind === "pool"
          ? `/app/liquidity?chain=${r.chain}&pool=${r.address}`
          : `/app/wallet/${r.chain}/${r.address}`;

export function GlobalSearch({ className }: { className?: string }) {
  const { chain } = useNetwork();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const { data, isFetching, error } = useQuery({
    queryKey: ["search", debounced, chain.slug],
    queryFn: async () => (await api.get<{ results: Result[]; error?: string; note?: string }>(`/api/search${qs({ q: debounced, chain: chain.slug })}`)).data,
    enabled: debounced.length >= 2,
    staleTime: 30_000,
  });
  const results = data?.results ?? [];
  const go = (r: Result) => {
    setOpen(false);
    setQ("");
    router.push(resultHref(r));
  };
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input
        ref={ref}
        data-testid="global-search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, results.length - 1));
          if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          if (e.key === "Enter" && results[active]) go(results[active]!);
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder={`Search address, tx hash or symbol on ${chain.shortName}…`}
        aria-label="Global search"
        className="h-9 w-full rounded-md border border-border bg-bg pl-8 pr-10 text-sm placeholder:text-muted/70 focus:border-ring focus:outline-none"
        spellCheck={false}
        autoComplete="off"
      />
      <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 font-mono text-[10px] text-muted sm:block">/</kbd>
      {open && debounced.length >= 2 && (
        <div className="absolute left-0 right-0 top-11 z-40 overflow-hidden rounded-md border border-border bg-surface shadow-lg" role="listbox">
          {isFetching && !data && <div className="p-3 text-xs text-muted">Searching on {chain.name}…</div>}
          {error && <div className="p-3 text-xs text-danger">{(error as Error).message}</div>}
          {data?.error && <div className="p-3 text-xs text-danger">{data.error}</div>}
          {data && !results.length && !data.error && <div className="p-3 text-xs text-muted">No matches. Paste a full 0x address or transaction hash. {data.note}</div>}
          {results.map((r, i) => (
            <button
              key={i}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(r)}
              className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-surface-2", i === active && "bg-surface-2")}
            >
              <span className="min-w-0">
                <span className="mr-2 rounded bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase text-ok">{r.kind}</span>
                <span className="font-medium">{r.label}</span>
                <span className="ml-2 font-mono text-xs text-muted">{r.kind === "tx" ? shortAddr(r.hash, 6) : shortAddr(r.address)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <ChainBadge chain={r.chain} />
                <ArrowRight className="size-3.5 text-muted" />
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
