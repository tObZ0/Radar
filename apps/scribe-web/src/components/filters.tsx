import Link from "next/link";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

/** Segmented links that update one query parameter while keeping the rest. */
export function Segmented({ base, params, name, options, value }: { base: string; params: Record<string, string | undefined>; name: string; options: { value: string; label: string }[]; value: string }) {
  return (
    <div className="inline-flex rounded-xl border border-rule bg-raised p-0.5 shadow-soft" role="tablist">
      {options.map((o) => {
        const next = new URLSearchParams(Object.entries({ ...params, [name]: o.value, page: undefined, cursor: undefined }).filter((e): e is [string, string] => !!e[1]));
        const active = o.value === value;
        return (
          <Link key={o.value} role="tab" aria-selected={active} href={`${base}?${next}`} scroll={false} className={cn("rounded-[10px] px-3 py-1.5 text-[13px] transition-colors", active ? "bg-ink text-paper" : "text-stone hover:text-ink")}>
            {o.label}
          </Link>
        );
      })}
    </div>
  );
}

/** Plain GET search form: works without JavaScript, keeps other filters as hidden fields. */
export function SearchForm({ action, name = "q", value, placeholder, keep }: { action: string; name?: string; value?: string; placeholder: string; keep?: Record<string, string | undefined> }) {
  return (
    <form action={action} className="relative w-full sm:max-w-sm" role="search">
      {Object.entries(keep ?? {}).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-2" />
      <input name={name} defaultValue={value} placeholder={placeholder} className="field h-10 pl-9 text-sm" aria-label={placeholder} />
    </form>
  );
}

export function Pager({ base, params, page, hasMore }: { base: string; params: Record<string, string | undefined>; page: number; hasMore: boolean }) {
  const href = (p: number) => `${base}?${new URLSearchParams(Object.entries({ ...params, page: p > 1 ? String(p) : undefined }).filter((e): e is [string, string] => !!e[1]))}`;
  if (page <= 1 && !hasMore) return null;
  return (
    <div className="mt-6 flex items-center justify-between text-sm">
      {page > 1 ? <Link href={href(page - 1)} className="text-ink-2 hover:text-ink">← Newer</Link> : <span />}
      <span className="text-stone">Page {page}</span>
      {hasMore ? <Link href={href(page + 1)} className="text-ink-2 hover:text-ink">Older →</Link> : <span />}
    </div>
  );
}
