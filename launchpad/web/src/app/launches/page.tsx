"use client";
import { useMemo, useState } from "react";
import { PageHeader, Segmented, Empty, Skeleton, Input, ButtonLink, Notice } from "@/components/ui";
import { RequireDeployment } from "@/components/gates";
import { LaunchCard } from "@/components/launch-card";
import { useLaunches } from "@/lib/launches";

type Filter = "all" | "locked" | "released" | "slashed";

export default function DiscoverPage() {
  const q = useLaunches();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data ?? []).filter(
      (l) =>
        (filter === "all" || (filter === "locked" && l.status === 1) || (filter === "released" && l.status === 2) || (filter === "slashed" && l.status === 3)) &&
        (!s || l.name.toLowerCase().includes(s) || l.symbol.toLowerCase().includes(s) || l.token.toLowerCase() === s),
    );
  }, [q.data, filter, search]);

  return (
    <>
      <PageHeader eyebrow="Discover" title="Launches" description="Every launch here was funded through the shielded pool and carries a bond held by the contract. Read straight from Elysium." action={<ButtonLink href="/create">Create launch</ButtonLink>} />
      <RequireDeployment>
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Segmented<Filter> value={filter} onChange={setFilter} options={[{ value: "all", label: "All" }, { value: "locked", label: "Locked" }, { value: "released", label: "Released" }, { value: "slashed", label: "Slashed" }]} />
          <div className="sm:w-72"><Input placeholder="Search name, symbol or address" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        </div>
        {q.isError && <Notice tone="bad">Could not read launches from the RPC: {(q.error as Error).message}</Notice>}
        {q.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}</div>
        ) : list.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((l) => <LaunchCard key={l.id.toString()} l={l} />)}</div>
        ) : (
          <Empty title={q.data?.length ? "No launches match" : "No launches yet"} action={<ButtonLink href="/create" variant="secondary">Create the first one</ButtonLink>}>
            {q.data?.length ? "Try a different filter." : "Launches appear here as soon as the relayer confirms them."}
          </Empty>
        )}
      </RequireDeployment>
    </>
  );
}
