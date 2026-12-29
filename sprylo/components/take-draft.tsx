"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "./api";
import { ChatNote } from "./chat";
import { Icon } from "./icons";
import { HostAvatar } from "./sprite";

/** Shown when a "continue in your wallet app" link is opened. A tap is needed, so link previews can't use it up. */
export function TakeDraft({ moveKey }: { moveKey: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const take = async () => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/drafts/take", { body: { key: moveKey } });
      window.location.replace(`/create?draft=${id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-5 px-6 py-20 text-center">
      <HostAvatar className="size-24 rounded-3xl" />
      <h1 className="text-3xl font-semibold tracking-tight">Continue your draft here</h1>
      <p className="leading-7 text-body">This moves the draft to this browser, so you can finish with the wallet you launched with. The other browser won&apos;t be able to open it any more.</p>
      {error && <ChatNote tone="error">{error}</ChatNote>}
      <button type="button" onClick={take} disabled={busy} className="btn btn-lime px-6 py-3.5">{busy ? "Moving…" : "Continue here"} <Icon name="arrow" size={18} /></button>
      <Link href="/create" className="text-sm font-semibold text-body hover:underline">Start a new draft instead</Link>
    </div>
  );
}
