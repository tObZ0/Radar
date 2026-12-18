"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, MessageSquarePlus, Trash2, Wrench } from "lucide-react";
import type { EvidenceRef } from "@scribe/core";
import { Markdown } from "../markdown";
import { Evidence } from "../evidence";
import { api } from "./api";
import { cn, timeAgo } from "@/lib/utils";

type Msg = { id: string; role: "user" | "assistant"; content: string; evidence?: EvidenceRef[]; toolCalls?: { name: string; ok: boolean; error?: string }[]; model?: string | null; pending?: boolean; error?: boolean };
type Thread = { id: string; title: string; updatedAt: string };

const SUGGESTIONS = ["What is happening on the network right now?", "Which runes are being minted most in recent blocks?", "Were there any large Bitcoin movements recently?", "What inscription types are being revealed?", "Show me the latest rune etchings"];

export function Chat({ llm, enabled, blockedReason }: { llm: boolean; enabled: boolean; blockedReason?: string }) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const loadThreads = () => api<{ threads: Thread[] }>("/api/ai/threads").then((r) => setThreads(r.threads)).catch(() => {});
  useEffect(() => {
    void loadThreads();
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs]);

  const open = async (id: string) => {
    setThreadId(id);
    const r = await api<{ messages: Msg[] }>(`/api/ai/threads/${id}`);
    setMsgs(r.messages);
  };
  const remove = async (id: string) => {
    await api(`/api/ai/threads/${id}`, { method: "DELETE" });
    if (id === threadId) {
      setThreadId(null);
      setMsgs([]);
    }
    loadThreads();
  };

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    setBusy(true);
    setMsgs((m) => [...m, { id: `u${Date.now()}`, role: "user", content: q }, { id: "pending", role: "assistant", content: "", pending: true }]);
    try {
      const r = await api<{ threadId: string; message: Msg }>("/api/ai/chat", { body: { message: q, threadId: threadId ?? undefined } });
      setThreadId(r.threadId);
      setMsgs((m) => [...m.filter((x) => !x.pending), r.message]);
      loadThreads();
    } catch (e) {
      setMsgs((m) => [...m.filter((x) => !x.pending), { id: `e${Date.now()}`, role: "assistant", content: e instanceof Error ? e.message : "Request failed", error: true }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[230px_1fr]">
      <aside className="order-2 lg:order-1">
        <button onClick={() => { setThreadId(null); setMsgs([]); }} className="mb-3 flex w-full items-center gap-2 rounded-xl border border-rule bg-raised px-3 py-2 text-sm shadow-soft hover:border-rule-strong">
          <MessageSquarePlus className="size-4 text-stone" /> New conversation
        </button>
        <div className="eyebrow mb-2 mt-5">Your conversations</div>
        {threads.length === 0 ? (
          <p className="text-xs leading-relaxed text-stone">Conversations are kept for this browser only.</p>
        ) : (
          <ul className="space-y-0.5">
            {threads.map((t) => (
              <li key={t.id} className="group flex items-center gap-1">
                <button onClick={() => open(t.id)} className={cn("min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-left text-[13px]", t.id === threadId ? "bg-sunk text-ink" : "text-ink-2 hover:bg-sunk/70")} title={t.title}>
                  {t.title}
                  <span className="block text-[11px] text-stone">{timeAgo(t.updatedAt)}</span>
                </button>
                <button onClick={() => remove(t.id)} className="rounded-md p-1 text-stone-2 opacity-0 transition-opacity hover:text-rust group-hover:opacity-100" aria-label="Delete conversation">
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <section className="order-1 flex min-h-[60vh] flex-col rounded-2xl border border-rule bg-raised shadow-soft lg:order-2">
        <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-8">
          {msgs.length === 0 ? (
            <div className="mx-auto max-w-lg py-10 text-center">
              <div className="serif text-2xl italic text-ink">Ask the witness.</div>
              <p className="mt-2 text-sm leading-relaxed text-stone">
                Scribe answers from the data it can reach right now and cites transaction ids and block heights. Verified facts and interpretation are kept apart. When something is unavailable, it says so.
              </p>
              {!llm && enabled && <p className="mt-3 rounded-lg bg-sunk px-3 py-2 text-xs text-ink-2">No language model is configured, so answers are direct data lookups chosen from your question, not written prose.</p>}
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} disabled={!enabled} onClick={() => send(s)} className="rounded-full border border-rule px-3 py-1.5 text-[13px] text-ink-2 transition-colors hover:border-bronze/40 hover:text-bronze disabled:opacity-50">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {msgs.map((m) => (
                <motion.div key={m.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                  {m.role === "user" ? (
                    <div className="max-w-[80%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[14.5px] text-paper">{m.content}</div>
                  ) : m.pending ? (
                    <div className="flex items-center gap-2 text-sm text-stone"><span className="pulse size-1.5 rounded-full bg-bronze" /> Reading the chain…</div>
                  ) : (
                    <div className={cn("w-full max-w-[92%]", m.error && "text-rust")}>
                      <Markdown text={m.content} />
                      {!!m.toolCalls?.length && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-stone">
                          <Wrench className="size-3" />
                          {m.toolCalls.map((t, i) => (
                            <span key={i} className={cn("rounded border border-rule px-1.5 py-0.5 font-mono", !t.ok && "border-rust/30 text-rust")} title={t.error}>{t.name}</span>
                          ))}
                        </div>
                      )}
                      {!!m.evidence?.length && (
                        <div className="mt-2">
                          <Evidence items={m.evidence} max={10} />
                        </div>
                      )}
                      {m.model && <div className="mt-2 text-[11px] text-stone-2">{m.model === "none (direct data)" ? "Direct data lookup" : m.model}</div>}
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          )}
          <div ref={end} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="border-t border-rule p-3 sm:p-4">
          {!enabled ? (
            <p className="px-2 py-2 text-sm text-stone">{blockedReason}</p>
          ) : (
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
                rows={1}
                maxLength={2000}
                placeholder="Ask about blocks, runes, inscriptions, fees or a transaction…"
                className="field max-h-40 min-h-[44px] flex-1 resize-none py-2.5 text-[14.5px]"
                aria-label="Message"
              />
              <button disabled={busy || !input.trim()} className="inline-flex size-11 items-center justify-center rounded-xl bg-ink text-paper transition-opacity disabled:opacity-40" aria-label="Send">
                <ArrowUp className="size-4" />
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
