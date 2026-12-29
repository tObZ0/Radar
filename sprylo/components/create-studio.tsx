"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage, Draft } from "@/lib/types";
import { api } from "./api";
import { Dot } from "./bits";
import { Bubble, ChatNote, Chips, Composer, Thread, Typing } from "./chat";
import { Icon } from "./icons";
import { LaunchPanel, type PanelMode } from "./launch-panel";
import { Avatar, HostAvatar } from "./sprite";
import { DEMO_NOTE, useHostChat, type HostChatStart } from "./use-host-chat";

const IDEAS = ["a frog wizard who casts spells", "a grumpy teapot that gives life advice", "a robot learning to garden"];
const CHANGES = ["Make the name shorter", "Try a different avatar", "Make the story funnier"];
const STEPS = ["Describe", "Generate", "Review", "Launch on Pons"];

function Steps({ current }: { current: number }) {
  return (
    <ol aria-label="Progress" className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
      {STEPS.map((label, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li key={label} aria-current={now ? "step" : undefined} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="hidden h-0.5 w-4.5 rounded bg-line sm:block" />}
            <span className={`flex items-center gap-2 whitespace-nowrap rounded-full border py-1.5 pl-1.5 pr-3.5 text-sm font-medium ${now ? "border-ink bg-ink text-white" : done ? "border-line bg-white" : "border-line bg-white text-muted"}`}>
              <span aria-hidden className={`grid size-6 place-items-center rounded-lg font-pixel text-[15px] ${now || done ? "bg-lime text-ink" : "bg-mist"}`}>{done ? <Icon name="check" size={15} /> : i + 1}</span>
              {label}{done && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function CreateStudio({ start, missing, demo }: { start: HostChatStart; missing: boolean; demo: boolean }) {
  const chat = useHostChat(start, demo);
  const { draft, load } = chat;
  const [mode, setMode] = useState<PanelMode>("review");
  const [saved, setSaved] = useState<Draft[]>([]);
  const [listError, setListError] = useState<string | null>(missing ? "That draft was not found in this browser. Drafts can only be opened in the browser that made them." : null);
  const panel = useRef<HTMLDivElement>(null);
  const launch = draft?.launch ?? null;
  const published = draft?.status === "published";
  const step = published ? 4 : launch ? (mode === "launch" ? 3 : 2) : chat.messages.length ? 1 : 0;

  const refresh = useCallback(() => { api<{ drafts: Draft[] }>("/api/drafts").then((r) => setSaved(r.drafts), () => {}); }, []);
  useEffect(refresh, [refresh, draft?.updatedAt, draft?.status]);

  // Keep the draft in the URL, so a reload or a shared bookmark brings it back.
  const draftId = draft?.id;
  useEffect(() => {
    const url = draftId ? `/create?draft=${draftId}` : "/create";
    if (window.location.pathname === "/create" && window.location.pathname + window.location.search !== url) window.history.replaceState(null, "", url);
  }, [draftId]);

  const startOver = () => { load({ draft: null, messages: [] }); setMode("review"); setListError(null); };
  const open = async (id: string) => {
    try {
      load(await api<{ draft: Draft; messages: ChatMessage[] }>(`/api/drafts/${id}`));
      setMode("review");
      setListError(null);
    } catch (e) { setListError((e as Error).message); }
  };
  const remove = async (d: Draft) => {
    if (!window.confirm(`Delete the draft of ${d.launch!.name}? This can't be undone.`)) return;
    try {
      await api(`/api/drafts/${d.id}`, { method: "DELETE" });
      if (d.id === draftId) startOver();
      refresh();
    } catch (e) { setListError((e as Error).message); }
  };
  const others = saved.filter((d) => d.id !== draftId);
  const face = <HostAvatar className="size-[34px] rounded-[11px]" />;

  return (
    <div className="mx-auto max-w-[1392px] px-4 pt-8 sm:px-8">
      <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
        <div><h1 className="text-[36px] font-semibold leading-tight tracking-[-0.035em]">Create your launch</h1><p className="mt-1.5 text-base text-muted">Chat with Sprylo. It designs the token, the pixel avatar and the agent.</p></div>
        <Steps current={step} />
      </div>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,470px)]">
        <section aria-label="Chat with Sprylo" className="card flex h-[min(690px,calc(100dvh-110px))] min-h-[520px] min-w-0 flex-col shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-line p-4 sm:px-5">
            <div className="flex items-center gap-3"><HostAvatar className="size-[46px] rounded-[14px]" /><div><h2 className="font-semibold">Sprylo</h2><p className="flex items-center gap-1.5 text-[13px] text-muted"><Dot className={chat.demo ? "bg-violet" : undefined} /> AI host agent · {chat.demo ? "preview" : "online"}</p></div></div>
            <button type="button" onClick={startOver} disabled={chat.pending || !chat.messages.length} className="btn btn-light px-3.5 py-2 text-sm">Start over</button>
          </div>
          <Thread watch={`${draftId}${chat.messages.length}${chat.pending}`} className="flex-1 p-4 sm:p-5">
            <Bubble role="assistant" avatar={face}>Hi, I&apos;m Sprylo. Tell me about the token you want to launch. A sentence is enough.</Bubble>
            {chat.messages.map((m) => <Bubble key={m.id} role={m.role} avatar={face}>{m.content}</Bubble>)}
            {chat.pending ? <Typing avatar={face} label="Sprylo is thinking" /> : (
              <div className="flex flex-col gap-3.5 sm:pl-11">
                <Chips solid items={chat.quickReplies} onPick={chat.send} />
                {launch && (
                  <div className="flex max-w-[440px] items-center gap-3 rounded-[18px] border border-line p-2.5">
                    <Avatar sprite={launch.sprite} className="size-[58px] rounded-xl" />
                    <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold">{launch.name}</p><p className="truncate font-mono text-[13px] text-muted">${launch.ticker} · pixel avatar + agent</p></div>
                    <button type="button" onClick={() => panel.current?.scrollIntoView({ block: "start" })} className="btn btn-light px-3 py-2 text-sm">View result</button>
                  </div>
                )}
              </div>
            )}
          </Thread>
          <div className="flex flex-col gap-3 p-4 pt-2 sm:px-4.5 sm:pb-4.5">
            {chat.error && <ChatNote tone="error">{chat.error}</ChatNote>}
            {chat.notice && <ChatNote>{chat.notice}</ChatNote>}
            {chat.demo && chat.messages.length > 0 && <ChatNote>{DEMO_NOTE}</ChatNote>}
            {!published && !chat.quickReplies.length && (launch || !chat.messages.length) && <Chips items={launch ? CHANGES : IDEAS} onPick={chat.send} disabled={chat.pending} />}
            <Composer placeholder={published ? "This token is published" : launch ? "Ask Sprylo to change something…" : "Describe your token idea…"} pending={chat.pending} disabled={published} onSend={chat.send} />
          </div>
        </section>
        <div ref={panel} className="flex min-w-0 scroll-mt-24 flex-col gap-4.5">
          <LaunchPanel key={draftId ?? "none"} draft={draft} mode={mode} setMode={setMode} onDraft={chat.setDraft} busy={chat.pending} onStartOver={startOver} />
          {listError && <ChatNote tone="error">{listError}</ChatNote>}
          {others.length > 0 && (
            <section aria-labelledby="saved" className="card p-4">
              <h2 id="saved" className="px-1 font-semibold">Your saved drafts</h2>
              <ul className="mt-2 flex flex-col">
                {others.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 border-t border-line px-1 py-2.5 first:border-0">
                    <Avatar sprite={d.launch!.sprite} className="size-10 rounded-[10px]" />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{d.launch!.name}</p><p className="font-mono text-xs text-muted">${d.launch!.ticker}{d.status === "published" ? " · published" : ""}</p></div>
                    <button type="button" disabled={chat.pending} onClick={() => open(d.id)} aria-label={`Open the draft of ${d.launch!.name}`} className="btn btn-light px-3 py-1.5 text-[13px]">Open</button>
                    {d.status !== "published" && <button type="button" onClick={() => remove(d)} aria-label={`Delete the draft of ${d.launch!.name}`} className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-red-700"><Icon name="trash" size={16} /></button>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
