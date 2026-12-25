"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Filter, Sort } from "@/lib/types";
import { exploreHref } from "@/lib/query";
import { Icon } from "./icons";


type Now = { q: string; filter: Filter; sort: Sort };

export function SearchBox(now: Now) {
  const router = useRouter();
  const [text, setText] = useState(now.q);
  const [busy, start] = useTransition();
  const sent = useRef(now.q);
  // Follow the URL on back, forward and "clear", but not while typing.
  useEffect(() => { if (now.q !== sent.current) { sent.current = now.q; setText(now.q); } }, [now.q]);
  useEffect(() => {
    const q = text.trim();
    if (q === sent.current) return;
    const t = setTimeout(() => { sent.current = q; start(() => router.replace(exploreHref({ ...now, q }), { scroll: false })); }, 250);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <form role="search" onSubmit={(e) => e.preventDefault()} className="flex w-full items-center gap-2.5 rounded-[14px] border border-line bg-white px-4 py-2.5 focus-within:border-violet md:w-[360px]">
      <Icon name="search" size={18} className={busy ? "animate-pulse text-grape" : "text-muted"} />
      <input type="search" aria-label="Search by name or ticker" placeholder="Search by name or ticker" maxLength={40} value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#7d8294] sm:text-[15px]" />
    </form>
  );
}

export function SortSelect(now: Now) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm text-body">Sort by
      <select value={now.sort} onChange={(e) => router.replace(exploreHref({ ...now, sort: e.target.value as Sort }), { scroll: false })} className="rounded-xl border border-line bg-white px-3 py-2 text-[15px] font-semibold text-ink">
        <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option>
      </select>
    </label>
  );
}
