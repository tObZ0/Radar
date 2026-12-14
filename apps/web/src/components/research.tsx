"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellPlus, Check, Plus, Star, Trash2 } from "lucide-react";
import { api, ApiError, qs } from "@/lib/client";
import { dateTime } from "@/lib/format";
import { useMe } from "./providers";
import { Button, Card, Empty, Rows } from "./ui";

interface WL { id: string; name: string; items: { id: string; kind: string; ref: string }[] }

/** Add a rune / wallet / tx to one of the user's watchlists. */
export function WatchButton({ kind, refId, label }: { kind: "RUNE" | "WALLET" | "TX"; refId: string; label?: string }) {
  const me = useMe();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const lists = useQuery({ queryKey: ["watchlists"], queryFn: () => api<{ watchlists: WL[] }>("/api/watchlists"), enabled: !!me.data?.user });
  const add = useMutation({
    mutationFn: (id: string) => api(`/api/watchlists/${id}/items`, { method: "POST", body: { kind, ref: refId, label } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["watchlists"] }); setOpen(false); },
  });
  if (!me.data?.user) return <Link href="/login" className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:bg-hover"><Star className="size-3.5" />Watch</Link>;
  const inLists = (lists.data?.watchlists ?? []).filter((l) => l.items.some((i) => i.kind === kind && i.ref === refId));
  return (
    <div className="relative">
      <Button size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Star className={`size-3.5 ${inLists.length ? "fill-accent text-accent" : ""}`} />{inLists.length ? "Watching" : "Watch"}
      </Button>
      {open && (
        <div className="pop absolute right-0 z-30 mt-1 w-56 py-1">
          {(lists.data?.watchlists ?? []).map((l) => {
            const has = inLists.some((x) => x.id === l.id);
            return (
              <button key={l.id} disabled={has || add.isPending} onClick={() => add.mutate(l.id)} className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-hover disabled:opacity-60">
                {l.name}{has && <Check className="size-3.5 text-up" />}
              </button>
            );
          })}
          {add.isError && <div className="px-3 py-1 text-xs text-down">{(add.error as ApiError).message}</div>}
          <Link href="/watchlists" className="block border-t border-line px-3 py-1.5 text-xs text-muted hover:text-ink">Manage watchlists</Link>
        </div>
      )}
    </div>
  );
}

export function AlertLink({ type, target }: { type: string; target?: string }) {
  return (
    <Link href={`/alerts${qs({ new: type, target })}`} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:bg-hover hover:text-ink">
      <BellPlus className="size-3.5" />Alert
    </Link>
  );
}

interface Note { id: string; title: string; body: string; subject: string | null; updatedAt: string }

/** Research notes attached to a subject (rune:/wallet:/tx:). Stored server-side per user. */
export function NotesPanel({ subject }: { subject: string }) {
  const me = useMe();
  const qc = useQueryClient();
  const notes = useQuery({ queryKey: ["notes", subject], queryFn: () => api<{ notes: Note[] }>(`/api/notes${qs({ subject })}`), enabled: !!me.data?.user });
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const create = useMutation({
    mutationFn: () => api("/api/notes", { method: "POST", body: { title, body, subject } }),
    onSuccess: () => { setTitle(""); setBody(""); void qc.invalidateQueries({ queryKey: ["notes"] }); },
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/api/notes/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["notes"] }) });
  if (!me.data?.user) return <Card title="Research notes"><Empty title="Sign in to keep research notes"><Link className="text-accent" href="/login">Sign in</Link> to save private notes on this {subject.split(":")[0]}.</Empty></Card>;
  return (
    <Card title="Research notes" sub="Private to your account">
      <form className="mb-4 space-y-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) create.mutate(); }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" maxLength={140} className="h-8 w-full rounded-md bg-bg px-3 text-sm shadow-[inset_0_0_0_1px_var(--color-line-strong)] focus:outline-none" />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="What did you observe? Link transactions, compare wallets…" rows={3} maxLength={20000} className="w-full rounded-md bg-bg px-3 py-2 text-sm shadow-[inset_0_0_0_1px_var(--color-line-strong)] focus:outline-none" />
        <div className="flex items-center justify-between">
          {create.isError ? <span className="text-xs text-down">{(create.error as ApiError).message}</span> : <span />}
          <Button size="sm" variant="primary" loading={create.isPending} disabled={!title.trim()}><Plus className="size-3.5" />Add note</Button>
        </div>
      </form>
      {notes.isLoading ? <Rows n={2} /> : (notes.data?.notes ?? []).length === 0 ? <div className="text-xs text-faint">No notes yet.</div> : (
        <ul className="space-y-3">
          {notes.data!.notes.map((n) => (
            <li key={n.id} className="rounded-md bg-bg p-3 shadow-[inset_0_0_0_1px_var(--color-line)]">
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-medium">{n.title}</div>
                <button onClick={() => del.mutate(n.id)} className="text-faint hover:text-down" aria-label="Delete note"><Trash2 className="size-3.5" /></button>
              </div>
              {n.body && <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted">{n.body}</p>}
              <div className="mt-1.5 text-[11px] text-faint">{dateTime(n.updatedAt)}</div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
