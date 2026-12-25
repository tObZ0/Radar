import { FILTERS, SORTS, type Filter, type Sort } from "./types";

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Reads Explore's URL parameters. Unknown values fall back to the defaults. */
export function parseTokenQuery(raw: Raw): { q: string; filter: Filter; sort: Sort; limit: number } {
  const filter = one(raw.filter) as Filter;
  const sort = one(raw.sort) as Sort;
  const limit = Math.trunc(Number(one(raw.limit)));
  return {
    q: one(raw.q).trim().slice(0, 40),
    filter: FILTERS.includes(filter) ? filter : "all",
    sort: SORTS.includes(sort) ? sort : "newest",
    limit: limit >= 1 ? Math.min(limit, 240) : 24,
  };
}

export function exploreHref(p: { q?: string; filter?: Filter; sort?: Sort; limit?: number }) {
  const s = new URLSearchParams();
  if (p.q) s.set("q", p.q);
  if (p.filter && p.filter !== "all") s.set("filter", p.filter);
  if (p.sort && p.sort !== "newest") s.set("sort", p.sort);
  if (p.limit && p.limit !== 24) s.set("limit", String(p.limit));
  return `/explore${s.size ? `?${s}` : ""}`;
}
