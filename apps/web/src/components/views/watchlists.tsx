"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { dateTime, int } from "@/lib/format";
import { RuneLink, TxLink, WalletLink } from "../entities";
import { useMe } from "../providers";
import { Badge, Button, Card, Empty, ErrorState, Input, PageHeader, Rows, Segmented, Select, Table, Td, Th } from "../ui";

interface Item {
  id: string; kind: "RUNE" | "WALLET" | "TX"; ref: string; label: string | null; note: string | null; createdAt: string;
  rune: { id: string; spacedName: string; symbol: string | null; holders: number; txCount: number; lastActivity: number | null; complete: boolean } | null;
  wallet: { owner: string; runes: number; last: number | null } | null;
  tx: { height: number | null; runes: number } | null;
}
interface WL { id: string; name: string; createdAt: string; items: Item[] }
interface Note { id: string; title: string; body: string; subject: string | null; updatedAt: string }

export function WatchlistsView() {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["watchlists"], queryFn: () => api<{ watchlists: WL[] }>("/api/watchlists"), enabled: !!me.data?.user });
  const [active, setActive] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [tab, setTab] = useState<"lists" | "notes">("lists");
  const create = useMutation({ mutationFn: () => api<{ watchlist: { id: string } }>("/api/watchlists", { method: "POST", body: { name: newName } }), onSuccess: (r) => { setNewName(""); setActive(r.watchlist.id); void qc.invalidateQueries({ queryKey: ["watchlists"] }); } });
  if (me.data && !me.data.user) return <div><PageHeader title="Watchlists" /><Card><Empty title="Sign in to keep watchlists"><Link href="/login" className="text-accent">Sign in</Link> to track runes, wallets and transactions and keep research notes.</Empty></Card></div>;
  const lists = q.data?.watchlists ?? [];
  const cur = lists.find((l) => l.id === active) ?? lists[0];
  return (
    <div className="space-y-4">
      <PageHeader title="Watchlists & research" sub="Runes, wallets and transactions you track, with live indexed figures, plus your research notes." actions={<Segmented value={tab} onChange={setTab} options={[{ value: "lists", label: "Watchlists" }, { value: "notes", label: "All notes" }]} />} />
      {tab === "notes" ? <AllNotes /> : (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <Card title="Lists" className="h-fit">
            {q.isLoading ? <Rows n={3} /> : (
              <ul className="space-y-0.5">
                {lists.map((l) => (
                  <li key={l.id}><button onClick={() => setActive(l.id)} className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm ${cur?.id === l.id ? "bg-hover text-ink" : "text-muted hover:bg-hover/60"}`}>{l.name}<span className="tnum text-xs text-faint">{l.items.length}</span></button></li>
                ))}
              </ul>
            )}
            <form className="mt-3 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) create.mutate(); }}>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New list" className="h-8 text-xs" maxLength={60} />
              <Button size="sm" aria-label="Create list"><Plus className="size-3.5" /></Button>
            </form>
            {create.isError && <p className="mt-1 text-xs text-down">{(create.error as ApiError).message}</p>}
          </Card>
          {q.isError ? <Card><ErrorState error={q.error} /></Card> : cur ? <ListCard list={cur} canDelete={lists.length > 1} /> : <Card><Rows /></Card>}
        </div>
      )}
    </div>
  );
}

function ListCard({ list, canDelete }: { list: WL; canDelete: boolean }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<"RUNE" | "WALLET" | "TX">("RUNE");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const inv = () => qc.invalidateQueries({ queryKey: ["watchlists"] });
  const add = useMutation({ mutationFn: () => api(`/api/watchlists/${list.id}/items`, { method: "POST", body: { kind, ref, note: note || undefined } }), onSuccess: () => { setRef(""); setNote(""); void inv(); } });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/watchlists/${list.id}/items/${id}`, { method: "DELETE" }), onSuccess: inv });
  const delList = useMutation({ mutationFn: () => api(`/api/watchlists/${list.id}`, { method: "DELETE" }), onSuccess: inv });
  return (
    <Card title={list.name} sub={`Created ${dateTime(list.createdAt)}`} action={canDelete && <Button size="sm" variant="danger" onClick={() => delList.mutate()}>Delete list</Button>}>
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (ref.trim()) add.mutate(); }}>
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Item type"><option value="RUNE">Rune</option><option value="WALLET">Wallet</option><option value="TX">Transaction</option></Select>
        <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder={kind === "RUNE" ? "Rune name or id" : kind === "WALLET" ? "Bitcoin address" : "Transaction id"} className="max-w-xs" aria-label="Reference" />
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="max-w-xs" maxLength={2000} aria-label="Note" />
        <Button variant="primary" loading={add.isPending}><Plus className="size-4" />Add</Button>
      </form>
      {add.isError && <p className="-mt-2 mb-3 text-xs text-down">{(add.error as ApiError).message}</p>}
      {list.items.length === 0 ? <Empty title="This list is empty">Add items here, or use the Watch button on any rune, wallet or transaction page.</Empty> : (
        <Table>
          <thead><tr><Th>Item</Th><Th>Type</Th><Th right>Indexed facts</Th><Th>Note</Th><Th /></tr></thead>
          <tbody>
            {list.items.map((i) => (
              <tr key={i.id} className="hover:bg-hover/40">
                <Td>{i.kind === "RUNE" ? (i.rune ? <RuneLink id={i.rune.id} name={i.rune.spacedName} symbol={i.rune.symbol} /> : <span className="font-mono text-xs">{i.ref}</span>) : i.kind === "WALLET" ? <WalletLink owner={i.ref} /> : <TxLink txid={i.ref} />}</Td>
                <Td><Badge>{i.kind.toLowerCase()}</Badge></Td>
                <Td right className="text-xs text-muted">
                  {i.rune && <>{int(i.rune.holders)} holders · {int(i.rune.txCount)} txs{i.rune.lastActivity && ` · last #${int(i.rune.lastActivity)}`}</>}
                  {i.wallet && <>{i.wallet.runes} runes held{i.wallet.last && ` · last #${int(i.wallet.last)}`}</>}
                  {i.tx && (i.tx.height ? <>block {int(i.tx.height)} · {i.tx.runes} rune{i.tx.runes === 1 ? "" : "s"}</> : "no rune activity indexed")}
                </Td>
                <Td className="max-w-[280px] truncate text-xs text-muted" title={i.note ?? undefined}>{i.note ?? ""}</Td>
                <Td><button onClick={() => remove.mutate(i.id)} className="text-faint hover:text-down" aria-label="Remove"><Trash2 className="size-3.5" /></button></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function AllNotes() {
  const q = useQuery({ queryKey: ["notes", "all"], queryFn: () => api<{ notes: Note[] }>("/api/notes") });
  const link = (s: string) => {
    const [k, ...rest] = s.split(":");
    const v = rest.join(":");
    return k === "rune" ? `/runes/${encodeURIComponent(v)}` : k === "wallet" ? `/wallets/${v}` : `/tx/${v}`;
  };
  return (
    <Card title="Research notes">
      {q.isError ? <ErrorState error={q.error} /> : !q.data ? <Rows /> : q.data.notes.length === 0 ? <Empty title="No notes yet">Add notes from any rune, wallet or transaction page.</Empty> : (
        <ul className="divide-y divide-line">
          {q.data.notes.map((n) => (
            <li key={n.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium">{n.title}</span>{n.subject && <Link href={link(n.subject)} className="font-mono text-[11px] text-faint hover:text-accent">{n.subject.length > 40 ? n.subject.slice(0, 40) + "…" : n.subject}</Link>}</div>
              {n.body && <p className="mt-1 whitespace-pre-wrap text-xs text-muted">{n.body}</p>}
              <div className="mt-1 text-[11px] text-faint">{dateTime(n.updatedAt)}</div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
