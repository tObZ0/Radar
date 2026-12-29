import type { Metadata } from "next";
import Link from "next/link";
import { SearchBox, SortSelect } from "@/components/explore-controls";
import { FeaturedCard, TokenCard } from "@/components/token-card";
import { exploreHref, parseTokenQuery } from "@/lib/query";
import { getFeatured, listTokens } from "@/lib/server/repo";
import type { Filter } from "@/lib/types";

export const metadata: Metadata = { title: "Explore launches", description: "Tokens designed with Sprylo, each with a pixel avatar and its own AI agent." };

const TABS: [Filter, string][] = [["all", "All"], ["new", "New"], ["chatted", "Most chatted"], ["animals", "Animals"], ["robots", "Robots"], ["food", "Food & drink"]];

export default async function Explore({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = parseTokenQuery(await searchParams);
  const { q, filter, sort, limit } = query;
  const front = filter === "all" && !q && sort === "newest";
  const [{ tokens, hasMore }, featured] = await Promise.all([listTokens(query), front ? getFeatured() : null]);
  const grid = tokens.filter((t) => t.id !== featured?.id);
  return (
    <div className="mx-auto max-w-[1392px] px-4 pt-10 sm:px-8">
      <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
        <div><h1 className="text-[38px] font-semibold leading-tight tracking-[-0.035em]">Explore launches</h1><p className="mt-2 text-base text-muted">Tokens designed with Sprylo, each with a pixel avatar and its own AI agent.</p></div>
        <SearchBox q={q} filter={filter} sort={sort} />
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <nav aria-label="Filter tokens" className="flex flex-wrap gap-2">
          {TABS.map(([value, label]) => (
            <Link key={value} href={exploreHref({ q, sort, filter: value })} scroll={false} aria-current={filter === value ? "true" : undefined}
              className={`rounded-full border px-4 py-2 text-[15px] font-medium transition ${filter === value ? "border-ink bg-ink text-white" : "border-line bg-white text-body hover:border-[#c9ccda]"}`}>{label}</Link>
          ))}
        </nav>
        <SortSelect q={q} filter={filter} sort={sort} />
      </div>
      {featured || grid.length ? (
        <>
        <h2 className="sr-only">Tokens</h2>
        <div className="mt-5 grid gap-4.5 sm:grid-cols-2 xl:grid-cols-4">
          {featured && <FeaturedCard token={featured} />}
          {grid.map((t) => <TokenCard key={t.id} token={t} />)}
        </div>
        </>
      ) : (
        <div className="card mt-5 flex flex-col items-center gap-4 px-6 py-16 text-center">
          <h2 className="text-xl font-semibold">{q ? `Nothing matches “${q}”` : filter === "chatted" ? "No chats yet" : "Nothing here yet"}</h2>
          <p className="max-w-md text-body">{q ? "Check the spelling, or search by ticker instead." : filter === "chatted" ? "Talk to any token's agent and it will show up here." : filter === "new" ? "New tokens appear here once their creators launch them." : "Be the first to design a token for this category."}</p>
          <Link href={filter === "chatted" || q ? "/explore" : "/create"} className="btn btn-dark px-5 py-2.5">{filter === "chatted" || q ? "See all tokens" : "Create a token"}</Link>
        </div>
      )}
      {hasMore && limit < 240 && <div className="mt-8 text-center"><Link href={exploreHref({ ...query, limit: limit + 24 })} scroll={false} className="btn btn-light px-6 py-3">Show more</Link></div>}
    </div>
  );
}
