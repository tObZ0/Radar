"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { AlertTriangle, Bot, CheckCircle2, Database, Loader2, ShieldAlert } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { dateTime } from "@/lib/format";
import type { VerifiedAnswer } from "@/lib/types";
import { TxLink, WalletLink } from "../entities";
import { useMe } from "../providers";
import { Badge, Button, Card, Empty, PageHeader, Unavailable } from "../ui";

type Call = { id: string; tool: string; input: unknown; ok: boolean; ms: number };
type Result =
  | { status: "answered"; answer: VerifiedAnswer; model: string; fallback: { from: string; to: string } | null; toolCalls: Call[]; ms: number }
  | { status: "unavailable"; reason: string }
  | { status: "refused" | "error"; reason: string; toolCalls: Call[]; ms: number };
interface Turn { question: string; result: Result | null; error?: string }

const EXAMPLES = [
  "Which runes had the most unusual activity in the last 6 hours, and which wallets drove it?",
  "Who accumulated the most of the top trending rune over the last 24 hours?",
  "Summarize the latest etchings with open mint terms.",
  "Has holder concentration changed for the most-held rune recently?",
];

export function AnalystView() {
  const me = useMe();
  const qc = useQueryClient();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const info = useQuery({ queryKey: ["analyst"], queryFn: () => api<{ configured: boolean; history: { id: string; question: string; createdAt: string; answer: { status: string } }[] }>("/api/analyst"), enabled: !!me.data?.user });
  const ask = useMutation({
    mutationFn: (q: string) => {
      const context = turns.filter((t) => t.result?.status === "answered").slice(-3).map((t) => ({ question: t.question, answer: (t.result as { answer: VerifiedAnswer }).answer.answer.slice(0, 4000) }));
      return api<Result>("/api/analyst", { method: "POST", body: { question: q, context } });
    },
    onMutate: (q) => { setTurns((t) => [...t, { question: q, result: null }]); setQuestion(""); },
    onSuccess: (r) => { setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, result: r } : x))); void qc.invalidateQueries({ queryKey: ["analyst"] }); },
    onError: (e) => setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: (e as ApiError).message } : x))),
  });

  if (me.data && !me.data.user) return (
    <div><PageHeader title="AI Rune Analyst" /><Card><Empty title="Sign in to use the analyst"><Link href="/login" className="text-accent">Sign in</Link> to ask questions. Each answer is logged to your account with the data it used.</Empty></Card></div>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
      <div className="min-w-0">
        <PageHeader title="AI Rune Analyst" sub="Answers only from this platform's indexed data. The analyst retrieves data through tools first, cites each fact, and every txid and address it cites is checked against what it retrieved." />
        {info.data && !info.data.configured && (
          <Card className="mb-4"><Unavailable title="The AI analyst is not configured on this server">Set <code className="font-mono">ANTHROPIC_API_KEY</code> for the web app to enable it. All other data on the platform remains available.</Unavailable></Card>
        )}
        <div className="space-y-4">
          {turns.length === 0 && (
            <Card title="Try asking">
              <div className="grid gap-2 md:grid-cols-2">
                {EXAMPLES.map((e) => <button key={e} onClick={() => setQuestion(e)} className="rounded-md bg-bg px-3 py-2.5 text-left text-sm text-muted shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-ink">{e}</button>)}
              </div>
            </Card>
          )}
          {turns.map((t, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              <div className="ml-auto w-fit max-w-[85%] rounded-lg bg-raised px-3.5 py-2.5 text-sm shadow-[inset_0_0_0_1px_var(--color-line-strong)]">{t.question}</div>
              {t.error ? <Card><div className="flex items-center gap-2 text-sm text-down"><AlertTriangle className="size-4" />{t.error}</div></Card>
                : !t.result ? <Card><div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" />Retrieving indexed data and analyzing…</div></Card>
                : <AnswerCard r={t.result} />}
            </motion.div>
          ))}
        </div>
        <form className="sticky bottom-0 mt-4 bg-bg/95 pt-2 pb-4 backdrop-blur" onSubmit={(e) => { e.preventDefault(); if (question.trim().length >= 3 && !ask.isPending) ask.mutate(question.trim()); }}>
          <div className="card flex items-end gap-2 p-2">
            <textarea value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }}
              rows={2} maxLength={2000} placeholder="Ask about runes, wallets, flows, etchings…" aria-label="Question" className="min-h-10 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm placeholder:text-faint focus:outline-none" />
            <Button variant="primary" loading={ask.isPending} disabled={question.trim().length < 3 || info.data?.configured === false}><Bot className="size-4" />Ask</Button>
          </div>
        </form>
      </div>
      <Card title="Your recent questions" className="h-fit">
        {!info.data?.history.length ? <div className="text-xs text-faint">None yet.</div> : (
          <ul className="space-y-2">
            {info.data.history.map((h) => (
              <li key={h.id}>
                <button onClick={() => setQuestion(h.question)} className="w-full text-left text-xs text-muted hover:text-ink">{h.question.slice(0, 120)}</button>
                <div className="text-[11px] text-faint">{dateTime(h.createdAt)} · {h.answer.status}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function AnswerCard({ r }: { r: Result }) {
  if (r.status === "unavailable") return <Card><Unavailable title="Analyst unavailable">{r.reason}</Unavailable></Card>;
  if (r.status !== "answered")
    return (
      <Card>
        <div className="flex items-start gap-2 text-sm">{r.status === "refused" ? <ShieldAlert className="mt-0.5 size-4 text-warn" /> : <AlertTriangle className="mt-0.5 size-4 text-down" />}<div><div className="text-ink">{r.reason}</div><Sources calls={r.toolCalls} /></div></div>
      </Card>
    );
  const a = r.answer;
  return (
    <Card>
      <div className="space-y-4">
        <p className="text-[15px] leading-relaxed text-ink">{a.answer}</p>
        {r.fallback && <p className="text-[11px] text-faint">Answered by {r.fallback.to} after {r.fallback.from} declined.</p>}
        {a.metrics.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {a.metrics.map((m, i) => (
              <div key={i} className="rounded-md bg-bg px-3 py-2 shadow-[inset_0_0_0_1px_var(--color-line)]">
                <div className="text-[11px] text-faint">{m.label}</div>
                <div className="tnum text-sm font-medium">{m.value}{m.unit && <span className="ml-1 text-xs text-muted">{m.unit}</span>}</div>
                <div className="mt-0.5 text-[10px] text-faint">{m.verbatim ? "from" : "computed from"} {m.sourceCall}</div>
              </div>
            ))}
          </div>
        )}
        {a.facts.length > 0 && (
          <Section title="Facts from the data" icon={<Database className="size-3.5" />}>
            <ul className="space-y-1.5 text-sm">{a.facts.map((f, i) => <li key={i} className="flex gap-2 text-muted"><CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-up" /><span>{f.statement} <span className="text-[11px] text-faint">[{f.sourceCall}]</span></span></li>)}</ul>
          </Section>
        )}
        {a.interpretation.length > 0 && (
          <Section title="Interpretation" icon={<Bot className="size-3.5" />}>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">{a.interpretation.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </Section>
        )}
        {(a.transactions.length > 0 || a.wallets.length > 0) && (
          <div className="grid gap-4 md:grid-cols-2">
            {a.transactions.length > 0 && <Section title="Supporting transactions"><ul className="space-y-1.5 text-xs">{a.transactions.map((t) => <li key={t.txid}><TxLink txid={t.txid} /> <span className="text-faint">— {t.note}</span></li>)}</ul></Section>}
            {a.wallets.length > 0 && <Section title="Wallets involved"><ul className="space-y-1.5 text-xs">{a.wallets.map((w) => <li key={w.address}><WalletLink owner={w.address} /> <span className="text-faint">— {w.note}</span></li>)}</ul></Section>}
          </div>
        )}
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-faint">
          <span>Period: <span className="text-muted">{a.period.description}</span>{a.period.from && <> ({a.period.from} → {a.period.to ?? "latest"})</>}</span>
          <span>{(r.ms / 1000).toFixed(1)}s · {r.model}</span>
        </div>
        {a.unavailable.length > 0 && (
          <div className="rounded-md bg-warn/5 px-3 py-2 text-xs shadow-[inset_0_0_0_1px_rgb(217_164_65/0.25)]">
            <div className="mb-1 font-medium text-warn">Data not available</div>
            <ul className="list-disc space-y-0.5 pl-4 text-muted">{a.unavailable.map((u, i) => <li key={i}>{u}</li>)}</ul>
          </div>
        )}
        {a.removed.length > 0 && <p className="text-[11px] text-faint">{a.removed.length} citation{a.removed.length > 1 ? "s" : ""} removed because {a.removed.length > 1 ? "they were" : "it was"} not found in the retrieved data.</p>}
        <Sources calls={r.toolCalls} />
      </div>
    </Card>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return <section><h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">{icon}{title}</h3>{children}</section>;
}

function Sources({ calls }: { calls: Call[] }) {
  if (!calls.length) return null;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-faint hover:text-muted">Sources: {calls.length} data quer{calls.length > 1 ? "ies" : "y"}</summary>
      <ul className="mt-2 space-y-1">
        {calls.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <Badge tone={c.ok ? "neutral" : "down"}>{c.id}</Badge>
            <span className="text-muted">{c.tool}</span>
            <span className="truncate text-faint">{JSON.stringify(c.input)}</span>
            <span className="text-faint">{c.ms}ms{!c.ok && " · failed"}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
