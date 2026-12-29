"use client";
import { useState } from "react";
import type { ChatMessage, Token } from "@/lib/types";
import { api } from "./api";
import { Dot } from "./bits";
import { Bubble, ChatNote, Chips, Composer, Thread, Typing } from "./chat";
import { copyText } from "./copy-button";
import { Icon } from "./icons";
import { Avatar } from "./sprite";

type Props = { token: Pick<Token, "slug" | "name" | "greeting" | "suggestions" | "sprite">; history: ChatMessage[]; demo: boolean };

function ShareButton({ name }: { name: string }) {
  const [label, setLabel] = useState("Share");
  const share = async () => {
    const url = window.location.origin + window.location.pathname;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) return void navigator.share({ title: `${name} on Sprylo`, url }).catch(() => {});
    setLabel((await copyText(url)) ? "Link copied" : "Copy failed");
    setTimeout(() => setLabel("Share"), 1800);
  };
  return <button type="button" onClick={share} aria-live="polite" className="btn btn-light px-3.5 py-2 text-sm"><Icon name="chat" size={15} /> {label}</button>;
}

export function TokenChat({ token, history, demo }: Props) {
  const [messages, setMessages] = useState(history);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const face = <Avatar sprite={token.sprite} className="size-9 rounded-[11px]" />;

  const send = async (text: string) => {
    if (pending) return false;
    const temp: ChatMessage = { id: `local-${Date.now()}`, role: "user", content: text };
    setMessages((m) => [...m, temp]);
    setPending(true);
    setError(null);
    try {
      const { message } = await api<{ message: ChatMessage }>(`/api/tokens/${token.slug}/chat`, { body: { message: text } });
      setMessages((m) => [...m, message]);
      return true;
    } catch (e) {
      setMessages((m) => m.filter((x) => x.id !== temp.id));
      setError((e as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  };

  return (
    <section id="chat" aria-label={`Chat with ${token.name}`} className="card flex h-[min(760px,calc(100dvh-110px))] min-h-[520px] scroll-mt-24 flex-col shadow-card">
      <div className="flex items-center justify-between gap-3 border-b border-line p-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar sprite={token.sprite} className="size-[46px] rounded-[14px]" />
          <div className="min-w-0"><p className="truncate font-semibold">{token.name}</p><p className="flex items-center gap-1.5 text-[13px] text-muted"><Dot className={demo ? "bg-violet" : undefined} /> Token agent · {demo ? "preview" : "replies in character"}</p></div>
        </div>
        <ShareButton name={token.name} />
      </div>
      <Thread watch={`${messages.length}${pending}`} className="flex-1 p-4 sm:px-5">
        <p className="py-1 text-center text-xs font-medium uppercase tracking-wide text-muted">Chat with the agent</p>
        <Bubble role="assistant" avatar={face}>{token.greeting}</Bubble>
        {messages.map((m) => <Bubble key={m.id} role={m.role} avatar={face}>{m.content}</Bubble>)}
        {pending && <Typing avatar={face} label={`${token.name} is typing`} />}
      </Thread>
      <div className="flex flex-col gap-3 p-4">
        {error && <ChatNote tone="error">{error}</ChatNote>}
        {demo && <ChatNote>Preview: this agent is using simple built-in replies for now.</ChatNote>}
        <Chips items={token.suggestions} onPick={send} disabled={pending} />
        <Composer placeholder={`Message ${token.name}…`} pending={pending} onSend={send} />
      </div>
    </section>
  );
}
