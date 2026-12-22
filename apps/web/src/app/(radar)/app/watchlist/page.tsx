"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { getChain } from "@radar/chains";
import { api, ApiError } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, ChainBadge } from "@/components/radar/address";
import { ChainSelect } from "@/components/radar/chain-select";
import { useNetwork } from "@/components/radar/network";
import { EmptyState, ErrorState, LoadingRows } from "@/components/radar/states";
import { RequireAuth } from "@/components/radar/require-auth";
import { useWatchlists, type WatchlistDto } from "@/components/radar/watch-button";
import { parseAddress } from "@radar/chains";

type Item = WatchlistDto["items"][number];
const hrefFor = (i: Item) => {
  const slug = getChain(i.chainId)?.slug;
  return i.kind === "TOKEN" ? `/app/token/${slug}/${i.address}` : i.kind === "WALLET" ? `/app/wallet/${slug}/${i.address}` : i.kind === "POOL" ? `/app/liquidity?chain=${slug}&pool=${i.address}` : `/app/deployers?chain=${slug}&address=${i.address}`;
};

function Inner() {
  const qc = useQueryClient();
  const lists = useWatchlists();
  const { chain: net } = useNetwork();
  const [newName, setNewName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<Item | null>(null);
  const [add, setAdd] = useState<{ listId: string } | null>(null);
  const inv = () => qc.invalidateQueries({ queryKey: ["watchlists"] });
  const onErr = (e: unknown) => setErr(e instanceof ApiError ? e.message : String(e));
  const createList = useMutation({ mutationFn: (name: string) => api.post("/api/watchlists", { name }), onSuccess: () => { setNewName(""); inv(); }, onError: onErr });
  const renameList = useMutation({ mutationFn: (v: { id: string; name: string }) => api.patch(`/api/watchlists/${v.id}`, { name: v.name }), onSuccess: inv, onError: onErr });
  const deleteList = useMutation({ mutationFn: (id: string) => api.del(`/api/watchlists/${id}`), onSuccess: inv, onError: onErr });
  const patchItem = useMutation({ mutationFn: (v: { id: string; body: Record<string, unknown> }) => api.patch(`/api/watchlists/items/${v.id}`, v.body), onSuccess: inv, onError: onErr });
  const delItem = useMutation({ mutationFn: (id: string) => api.del(`/api/watchlists/items/${id}`), onSuccess: inv, onError: onErr });

  if (lists.isLoading) return <LoadingRows />;
  if (lists.error) return <ErrorState error={lists.error} onRetry={() => lists.refetch()} />;
  const data = lists.data!;
  const move = (l: WatchlistDto, idx: number, dir: -1 | 1) => {
    const items = [...l.items].sort((a, b) => a.position - b.position);
    const j = idx + dir;
    if (j < 0 || j >= items.length) return;
    patchItem.mutate({ id: items[idx]!.id, body: { position: items[j]!.position === items[idx]!.position ? items[idx]!.position + dir : items[j]!.position } });
    patchItem.mutate({ id: items[j]!.id, body: { position: items[idx]!.position } });
  };
  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) createList.mutate(newName.trim());
        }}
      >
        <Input placeholder="New watchlist name" value={newName} onChange={(e) => setNewName(e.target.value)} className="max-w-xs" maxLength={60} aria-label="New watchlist name" />
        <Button type="submit" variant="secondary" disabled={!newName.trim()}>
          <Plus /> Create list
        </Button>
      </form>
      {err && (
        <p className="text-sm text-danger" role="alert">
          {err}
        </p>
      )}
      {data.map((l) => {
        const items = [...l.items].sort((a, b) => a.position - b.position);
        return (
          <Card key={l.id} data-testid="watchlist">
            <CardHeader>
              <CardTitle>
                {l.name} <span className="ml-1 text-xs font-normal text-muted">{items.length} items</span>
              </CardTitle>
              <div className="flex gap-1">
                <Button size="sm" variant="secondary" onClick={() => setAdd({ listId: l.id })}>
                  <Plus /> Add
                </Button>
                <Button size="icon" variant="ghost" aria-label="Rename list" onClick={() => { const n = prompt("Rename watchlist", l.name); if (n?.trim()) renameList.mutate({ id: l.id, name: n.trim() }); }}>
                  <Pencil />
                </Button>
                <Button size="icon" variant="ghost" aria-label="Delete list" onClick={() => confirm(`Delete "${l.name}" and its items?`) && deleteList.mutate(l.id)}>
                  <Trash2 />
                </Button>
              </div>
            </CardHeader>
            {!items.length ? (
              <EmptyState title="Empty list">Use the Watch button on any token, wallet, pool or deployer page, or add an address here.</EmptyState>
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Type</TH>
                    <TH>Network</TH>
                    <TH>Address</TH>
                    <TH>Label / note</TH>
                    <TH />
                  </tr>
                </THead>
                <TBody>
                  {items.map((i, idx) => (
                    <TR key={i.id} data-testid="watch-item">
                      <TD>
                        <Badge>{i.kind.toLowerCase()}</Badge>
                      </TD>
                      <TD>
                        <ChainBadge chain={i.chainId} />
                      </TD>
                      <TD>
                        <Address address={i.address} chain={i.chainId} kind={i.kind === "TOKEN" ? "token" : i.kind === "POOL" ? "pool" : i.kind === "DEPLOYER" ? "deployer" : "wallet"} />
                      </TD>
                      <TD className="max-w-60 truncate text-xs">
                        <span className="font-medium">{i.label}</span> <span className="text-muted">{i.note}</span>
                      </TD>
                      <TD className="text-right">
                        <Button size="icon" variant="ghost" aria-label="Move up" onClick={() => move(l, idx, -1)} disabled={idx === 0}>
                          <ArrowUp />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Move down" onClick={() => move(l, idx, 1)} disabled={idx === items.length - 1}>
                          <ArrowDown />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEdit(i)}>
                          <Pencil />
                        </Button>
                        <Button size="icon" variant="ghost" asChild aria-label="Open">
                          <Link href={hrefFor(i)}>
                            <ExternalLink />
                          </Link>
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => delItem.mutate(i.id)} data-testid="remove-item">
                          <Trash2 />
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        );
      })}
      {edit && <EditItem item={edit} lists={data} onClose={() => setEdit(null)} onSave={(body) => { patchItem.mutate({ id: edit.id, body }); setEdit(null); }} />}
      {add && <AddItem listId={add.listId} defaultChain={net.slug} onClose={() => setAdd(null)} onDone={inv} />}
    </div>
  );
}

function EditItem({ item, lists, onClose, onSave }: { item: Item; lists: WatchlistDto[]; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const [label, setLabel] = useState(item.label ?? "");
  const [note, setNote] = useState(item.note ?? "");
  const current = lists.find((l) => l.items.some((i) => i.id === item.id))!;
  const [listId, setListId] = useState(current.id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Edit item">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave({ label: label || null, note: note || null, ...(listId !== current.id ? { watchlistId: listId } : {}) }); }}>
          <div className="space-y-1">
            <Label htmlFor="i-label">Label</Label>
            <Input id="i-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="i-note">Note</Label>
            <Input id="i-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="i-list">List</Label>
            <NativeSelect id="i-list" className="w-full" value={listId} onChange={(e) => setListId(e.target.value)}>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddItem({ listId, defaultChain, onClose, onDone }: { listId: string; defaultChain: string; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState("WALLET");
  const [chain, setChain] = useState(defaultChain);
  const [address, setAddress] = useState("");
  const [label, setLabel] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const m = useMutation({ mutationFn: () => api.post(`/api/watchlists/${listId}/items`, { kind, chain, address, label: label || undefined }), onSuccess: () => { onDone(); onClose(); }, onError: (e) => setErr((e as Error).message) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Add to watchlist">
        <form className="space-y-3" data-testid="add-item-form" onSubmit={(e) => { e.preventDefault(); if (!parseAddress(address)) return setErr("Invalid address"); m.mutate(); }}>
          <div className="grid grid-cols-2 gap-2">
            <NativeSelect value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
              <option value="WALLET">Wallet</option>
              <option value="TOKEN">Token</option>
              <option value="POOL">Pool</option>
              <option value="DEPLOYER">Deployer</option>
            </NativeSelect>
            <ChainSelect value={chain} onChange={setChain} />
          </div>
          <Input className="font-mono" placeholder="0x…" value={address} onChange={(e) => setAddress(e.target.value)} aria-label="Address" />
          <Input placeholder="Label (optional)" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Label" />
          {err && <p className="text-sm text-danger">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={m.isPending}>
              Add
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function WatchlistPage() {
  return (
    <>
      <PageHeader eyebrow="Watchlist" title="Saved tokens, wallets, pools and deployers" description="Stored server-side against your wallet identity, so lists persist across sessions and devices. Watched wallets and tokens are also indexed by the worker." />
      <RequireAuth feature="watchlists">
        <Inner />
      </RequireAuth>
    </>
  );
}
