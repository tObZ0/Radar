"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { api } from "./api";
import { cn } from "@/lib/utils";

type Result = { type: string; label: string; href: string; detail?: string };

/** Search blocks, transactions, addresses, runes and inscriptions. Enter jumps to the first match. */
export function GlobalSearch({ large = false, placeholder = "Block, tx, address, rune, inscription" }: { large?: boolean; placeholder?: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q.trim()) {
      setResults([]);
      setErr(null);
      return;
    }
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await api<{ results: Result[] }>(`/api/search?q=${encodeURIComponent(q.trim())}`);
        setResults(r.results);
        setErr(null);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Search failed");
      } finally {
        setBusy(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };

  return (
    <div ref={box} className={cn("relative", large ? "w-full" : "w-[260px] lg:w-[300px]")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (results[0]) go(results[0].href);
        }}
        role="search"
      >
        <Search className={cn("pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-2", large ? "size-[18px]" : "size-4")} />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          aria-label="Search"
          className={cn("field pl-9", large ? "h-12 rounded-2xl text-[15px]" : "h-9 text-[13px]")}
        />
      </form>
      {open && q.trim() && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-full min-w-[280px] overflow-hidden rounded-xl border border-rule bg-raised shadow-lift">
          {busy && !results.length ? (
            <div className="px-4 py-3 text-sm text-stone">Searching…</div>
          ) : err ? (
            <div className="px-4 py-3 text-sm text-rust">{err}</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-3 text-sm text-stone">No match. Try a block height, txid, address, rune name or id (840000:3), or inscription id.</div>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-1">
              {results.map((r, i) => (
                <li key={i}>
                  <button onClick={() => go(r.href)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-sunk">
                    <span className="min-w-0 truncate text-ink">{r.label}</span>
                    <span className="shrink-0 text-[11px] uppercase tracking-wider text-stone">{r.detail ?? r.type}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
