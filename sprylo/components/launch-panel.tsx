"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useConnection, useSignMessage } from "wagmi";
import { LIMITS, PONS_LAUNCH_URL } from "@/lib/config";
import { CATEGORIES, type Category, type Draft, type Launch } from "@/lib/types";
import { api } from "./api";
import { PixelTag } from "./bits";
import { ChatNote } from "./chat";
import { CopyButton, copyText } from "./copy-button";
import { Icon } from "./icons";
import { Avatar, HostAvatar } from "./sprite";
import { WalletButton } from "./wallet";

export type PanelMode = "review" | "edit" | "launch";
type Props = { draft: Draft | null; mode: PanelMode; setMode: (m: PanelMode) => void; onDraft: (d: Draft) => void; busy: boolean; onStartOver: () => void };

const CATEGORY_LABEL: Record<Category, string> = { animals: "Animals", robots: "Robots", food: "Food & drink", space: "Space", fantasy: "Fantasy", other: "Other" };

const Shell = ({ title, tag, children }: { title: string; tag?: string; children: ReactNode }) => (
  <section aria-label={title} className="card p-5 shadow-card">
    <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-semibold">{title}</h2>{tag && <PixelTag>{tag}</PixelTag>}</div>
    {children}
  </section>
);

const Box = ({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) => (
  <div><p className="label">{label}</p><p className={`mt-1.5 rounded-[14px] border border-line bg-[#fbfbfd] px-3 py-2.5 font-medium [overflow-wrap:anywhere] ${mono ? "font-mono font-semibold" : ""}`}>{children}</p></div>
);

export function LaunchPanel({ draft, mode, setMode, onDraft, busy, onStartOver }: Props) {
  const launch = draft?.launch;
  if (!draft || !launch) {
    return (
      <Shell title="Generated launch">
        <div className="flex flex-col items-center gap-4 rounded-[20px] border border-dashed border-[#c9ccda] px-6 py-14 text-center">
          <HostAvatar className="size-24 rounded-3xl" />
          <p className="max-w-[290px] text-[15px] leading-6 text-body">{busy ? "Sprylo is working on it…" : "Your token's name, story, pixel avatar and agent will appear here once Sprylo has your idea."}</p>
        </div>
      </Shell>
    );
  }
  if (draft.status === "published" && draft.tokenSlug) {
    return (
      <Shell title={`${launch.name} is on Explore`} tag="Live">
        <div className="flex flex-col items-center gap-4 text-center">
          <Avatar sprite={launch.sprite} label={`Pixel avatar of ${launch.name}`} className="size-36 rounded-3xl" />
          <p className="text-[15px] leading-6 text-body">The token page is public, and anyone can chat with its agent.</p>
          <Link href={`/token/${draft.tokenSlug}`} className="btn btn-lime w-full py-3">Open the token page <Icon name="arrow" size={17} /></Link>
          <button type="button" onClick={onStartOver} className="btn btn-light w-full py-3">Create another</button>
        </div>
      </Shell>
    );
  }
  if (mode === "edit") return <EditForm draft={draft} launch={launch} onDone={(d) => { if (d) onDraft(d); setMode("review"); }} />;
  if (mode === "launch") return <LaunchSteps draft={draft} launch={launch} onBack={() => setMode("review")} onDraft={onDraft} />;
  return <Review draft={draft} launch={launch} busy={busy} setMode={setMode} onDraft={onDraft} />;
}

function Review({ draft, launch, busy, setMode, onDraft }: { draft: Draft; launch: Launch; busy: boolean; setMode: (m: PanelMode) => void; onDraft: (d: Draft) => void }) {
  const [drawing, setDrawing] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const redraw = async () => {
    setDrawing(true);
    setNote(null);
    try {
      const res = await api<{ draft: Draft; notice: string | null }>(`/api/drafts/${draft.id}/redraw`, { method: "POST" });
      onDraft(res.draft);
      if (res.notice) setNote({ text: res.notice, tone: "info" });
    } catch (e) {
      setNote({ text: (e as Error).message, tone: "error" });
    } finally {
      setDrawing(false);
    }
  };
  const locked = busy || drawing;
  return (
    <Shell title="Generated launch" tag="Draft">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 min-[420px]:flex-row">
          <div className="relative size-[150px] shrink-0">
            <Avatar sprite={launch.sprite} label={`Pixel avatar of ${launch.name}`} className={`size-full rounded-[20px] ${drawing ? "animate-pulse" : ""}`} />
            <button type="button" onClick={redraw} disabled={locked} className="btn btn-dark absolute -bottom-1.5 -right-1.5 border-2 border-white px-2.5 py-1 text-[13px] disabled:opacity-100">{drawing ? "Drawing…" : "Redraw"}</button>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3"><Box label="Name">{launch.name}</Box><Box label="Ticker" mono>${launch.ticker}</Box></div>
        </div>
        <div><p className="label">Story</p><p className="mt-1.5 rounded-[14px] border border-line bg-[#fbfbfd] px-3 py-2.5 text-[15px] leading-[22px] text-body [overflow-wrap:anywhere]">{launch.story}</p></div>
        <div className="flex items-center gap-3 rounded-2xl border border-[#dcd8ff] bg-[#f5f3ff] p-3">
          <Avatar sprite={launch.sprite} className="size-11 rounded-xl" />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold">Token agent: {launch.name}</p>
            <p className="mt-0.5 text-[13px] leading-[19px] text-body">{launch.personality} Visitors can chat with it on the token page.</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">{launch.traits.map((t) => <span key={t} className="rounded-full border border-[#dcd8ff] bg-white px-2 py-0.5 text-xs font-medium text-violetink">{t}</span>)}</div>
          </div>
        </div>
        {note && <ChatNote tone={note.tone}>{note.text}</ChatNote>}
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" disabled={locked} onClick={() => setMode("edit")} className="btn btn-light px-3 py-3 text-[15px]">Edit details</button>
          {/* A real link, so popup blockers leave the new tab alone. */}
          <a href={PONS_LAUNCH_URL} target="_blank" rel="noopener noreferrer" aria-disabled={locked} onClick={(e) => (locked ? e.preventDefault() : setMode("launch"))} className={`btn btn-lime px-3 py-3 text-[15px] ${locked ? "opacity-50" : ""}`}>Launch on Pons <Icon name="out" size={16} /></a>
        </div>
        <p className="text-center text-[13px] text-muted">Draft saved. Pons opens in a new tab, and your details stay here to copy.</p>
      </div>
    </Shell>
  );
}

function EditForm({ draft, launch, onDone }: { draft: Draft; launch: Launch; onDone: (d: Draft | null) => void }) {
  const [form, setForm] = useState({ name: launch.name, ticker: launch.ticker, story: launch.story, personality: launch.personality, traits: launch.traits.join(", "), category: launch.category });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body = { ...form, traits: form.traits.split(",").map((t) => t.trim()).filter(Boolean) };
      onDone((await api<{ draft: Draft }>(`/api/drafts/${draft.id}`, { method: "PATCH", body })).draft);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };
  return (
    <Shell title="Edit details" tag="Draft">
      <form onSubmit={save} className="flex flex-col gap-3.5">
        <label className="label flex flex-col gap-1.5">Name<input className="field normal-case tracking-normal font-normal text-ink" required maxLength={LIMITS.name} value={form.name} onChange={set("name")} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="label flex flex-col gap-1.5">Ticker<input className="field font-mono font-normal uppercase text-ink" required maxLength={LIMITS.ticker + 1} value={form.ticker} onChange={set("ticker")} /></label>
          <label className="label flex flex-col gap-1.5">Category<select className="field normal-case tracking-normal font-normal text-ink" value={form.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>
        </div>
        <label className="label flex flex-col gap-1.5">Story<textarea className="field min-h-32 normal-case leading-[22px] tracking-normal font-normal text-ink" required maxLength={LIMITS.story} value={form.story} onChange={set("story")} /></label>
        <label className="label flex flex-col gap-1.5">How the agent talks<textarea className="field min-h-16 normal-case tracking-normal font-normal text-ink" required maxLength={LIMITS.personality} value={form.personality} onChange={set("personality")} /></label>
        <label className="label flex flex-col gap-1.5">Traits, separated by commas<input className="field normal-case tracking-normal font-normal text-ink" required value={form.traits} onChange={set("traits")} /></label>
        {error && <ChatNote tone="error">{error}</ChatNote>}
        <div className="grid grid-cols-2 gap-2.5"><button type="button" onClick={() => onDone(null)} disabled={saving} className="btn btn-light py-3">Cancel</button><button type="submit" disabled={saving} className="btn btn-lime py-3">{saving ? "Saving…" : "Save draft"}</button></div>
      </form>
    </Shell>
  );
}

function LaunchSteps({ draft, launch, onBack, onDraft }: { draft: Draft; launch: Launch; onBack: () => void; onDraft: (d: Draft) => void }) {
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<"check" | "sign" | null>(null);
  const [link, setLink] = useState<{ note: string; url?: string } | null>(null);
  const { address: wallet } = useConnection();
  const { mutateAsync: signMessage } = useSignMessage();
  // Wallets exist only in the browser, so wait for mount to match the server's HTML.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const connected = mounted && Boolean(wallet);
  const publish = async (e: FormEvent) => {
    e.preventDefault();
    setSending("check");
    setError(null);
    try {
      const send = (signature?: string) => api<{ slug?: string; sign?: string }>(`/api/drafts/${draft.id}/publish`, { body: { address, wallet, signature } });
      let res = await send();
      if (res.sign) {
        setSending("sign");
        const signature = await signMessage({ message: res.sign }).catch(() => { throw new Error("The signature was declined or didn't finish. Nothing was listed. Try again when you're ready."); });
        setSending("check");
        res = await send(signature);
      }
      const slug = res.slug!;
      onDraft({ ...draft, status: "published", tokenSlug: slug, updatedAt: Date.now() });
    } catch (err) {
      setError((err as Error).message);
      setSending(null);
    }
  };
  const moveLink = async () => {
    try {
      const { key } = await api<{ key: string }>(`/api/drafts/${draft.id}/move`, { method: "POST" });
      const url = `${window.location.origin}/create?move=${key}`;
      setLink((await copyText(url)) ? { note: "Link copied. Open it in your wallet app's browser within 15 minutes. It works once." } : { note: "Copy this link and open it in your wallet app's browser within 15 minutes. It works once.", url });
    } catch (err) {
      setLink({ note: (err as Error).message });
    }
  };
  const row = (label: string, text: string, mono?: boolean) => (
    <div className="flex items-start justify-between gap-3 rounded-[14px] border border-line bg-[#fbfbfd] py-2 pl-3 pr-2">
      <div className="min-w-0"><p className="label">{label}</p><p className={`mt-0.5 text-[15px] leading-[22px] [overflow-wrap:anywhere] ${mono ? "font-mono font-semibold" : ""}`}>{text}</p></div>
      <CopyButton text={text} label={`Copy the ${label.toLowerCase()}`} showText />
    </div>
  );
  const num = (n: number, text: string) => <h3 className="flex items-center gap-2.5 text-[15px] font-semibold"><span aria-hidden className="grid size-6 place-items-center rounded-lg bg-ink font-pixel text-[15px] text-lime">{n}</span>{text}</h3>;
  return (
    <Shell title="Launch on Pons">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2.5">
          {num(1, "Copy these into the Pons launch form")}
          {row("Name", launch.name)}
          {row("Ticker", launch.ticker, true)}
          {row("Story", launch.story)}
          <p className="text-[13px] text-muted">On Pons, the story goes in the Description field.</p>
          <div className="flex items-center gap-3 rounded-[14px] border border-line bg-[#fbfbfd] p-2.5">
            <Avatar sprite={launch.sprite} label={`Pixel avatar of ${launch.name}`} className="size-14 rounded-xl" />
            <p className="flex-1 text-sm text-body">Download the avatar, then upload it on Pons.</p>
            <a href={`/api/drafts/${draft.id}/avatar`} download className="btn btn-light px-3 py-2 text-sm"><Icon name="download" size={16} /> PNG</a>
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          {num(2, "Finish the launch on Pons")}
          <p className="text-sm leading-5 text-body">Use the same name and ticker. Pons shows its fees, and you sign with your own wallet there.</p>
          <a href={PONS_LAUNCH_URL} target="_blank" rel="noopener noreferrer" className="btn btn-dark py-3 text-[15px]">Open Pons <Icon name="out" size={16} /></a>
        </div>
        <form onSubmit={publish} className="flex flex-col gap-2.5">
          {num(3, "List it on Sprylo")}
          <label className="sr-only" htmlFor="address">Contract address</label>
          <input id="address" className="field font-mono text-sm" placeholder="0x…" autoComplete="off" spellCheck={false} required value={address} onChange={(e) => setAddress(e.target.value)} aria-describedby="address-help" />
          <p id="address-help" className="text-[13px] leading-5 text-muted">Paste the token&apos;s contract address from Pons. A listed token can&apos;t be edited.</p>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-[#fbfbfd] p-3">
            <p className="min-w-0 flex-1 basis-48 text-[13px] leading-5 text-body">{connected ? "You'll sign a free message to prove you launched it. It is not a transaction." : "Connect the wallet you launched with. This stops anyone else from listing your token."}</p>
            <WalletButton className="px-3.5! py-2! text-sm!" />
          </div>
          {!connected && <p className="text-[13px] leading-5 text-muted">Wallet in a phone app? <button type="button" onClick={moveLink} className="font-semibold text-body underline underline-offset-2">Copy a link to finish there</button></p>}
          {link && <ChatNote>{link.note}{link.url && <span className="mt-1 block select-all font-mono text-xs [overflow-wrap:anywhere]">{link.url}</span>}</ChatNote>}
          {error && <ChatNote tone="error">{error}</ChatNote>}
          <button type="submit" disabled={Boolean(sending) || !address.trim() || !connected} className="btn btn-lime py-3">{sending === "sign" ? "Sign in your wallet…" : sending ? "Checking the contract…" : "Publish to Explore"}</button>
        </form>
        <button type="button" onClick={onBack} disabled={Boolean(sending)} className="text-sm font-semibold text-body underline-offset-4 hover:underline">Back to review</button>
      </div>
    </Shell>
  );
}
