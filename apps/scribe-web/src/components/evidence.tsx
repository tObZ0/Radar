import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { EvidenceRef } from "@scribe/core";
import { short } from "@/lib/utils";

/** Evidence chips: every observation links to the chain data it rests on. */
export function Evidence({ items, max = 6 }: { items: EvidenceRef[]; max?: number }) {
  const seen = new Set<string>();
  const list = items.filter((e) => {
    const k = JSON.stringify(e);
    if (seen.has(k) || e.kind === "source") return false;
    seen.add(k);
    return true;
  });
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.slice(0, max).map((e, i) => {
        const { href, label, kind } = link(e);
        return (
          <Link key={i} href={href} className="group inline-flex h-6 items-center gap-1 rounded-md border border-rule bg-paper px-1.5 font-mono text-[11px] text-ink-2 transition-colors hover:border-bronze/40 hover:text-bronze">
            <span className="text-stone-2 group-hover:text-bronze/70">{kind}</span>
            {label}
            <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </Link>
        );
      })}
    </div>
  );
}

function link(e: EvidenceRef): { href: string; label: string; kind: string } {
  switch (e.kind) {
    case "tx":
      return { href: `/network/tx/${e.txid}`, label: short(e.txid, 5), kind: "tx" };
    case "block":
      return { href: `/network/block/${e.height}`, label: e.height.toLocaleString("en-US"), kind: "block" };
    case "rune":
      return { href: `/runes/${encodeURIComponent(e.runeId)}`, label: e.name ?? e.runeId, kind: "rune" };
    case "inscription":
      return { href: `/ordinals/${e.id}`, label: short(e.id, 5), kind: "insc" };
    case "address":
      return { href: `/network/address/${e.address}`, label: short(e.address, 5), kind: "addr" };
    default:
      return { href: "#", label: e.name, kind: "src" };
  }
}
