"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Dices, Download, ExternalLink, Link2 } from "lucide-react";
import {
  commitmentHex, encodeEtching, formatAmount, formatSpacedName, maxSupply, parseAmount, parseSpacedName, sanitizeSpacedName, toScriptHex, unlockHeight,
  type Etching, type Segment,
} from "@radar/runes";
import { PageHeader } from "@/components/radar/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api, qs } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { MintRace } from "./mint-race";
import { RuneCard, downloadCard } from "./rune-card";

const DEFAULTS = { name: "MAGIC•INTERNET•RUNE", symbol: "🧙", decimals: "0", perMint: "1,000", cap: "21,000", premine: "0", window: "", turbo: "" };
type Form = typeof DEFAULTS;
type Field = keyof Form;

const WORDS = [
  ["MAGIC", "ORANGE", "COSMIC", "ANCIENT", "FERAL", "SLEEPY", "GOLDEN", "ELECTRIC", "HAUNTED", "TURBO", "LUNAR", "RECKLESS"],
  ["INTERNET", "PIZZA", "GOBLIN", "WIZARD", "FROG", "BLOCK", "THUNDER", "PICKLE", "SATOSHI", "MOOSE", "NOODLE", "COMET"],
  ["RUNE", "CLUB", "PARTY", "STONE", "FORGE", "RITUAL", "MACHINE", "ORACLE"],
];
const SYMBOLS = ["🧙", "🍊", "🐸", "⚡", "🍕", "🌕", "🔥", "🗿", "🥒", "🫎", "🍜", "☄"];
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

const EXPLAIN: Record<string, string> = {
  "Runestone header": "Marks this output as a Runes message and gives the length of what follows.",
  Flags: "Says this message creates a rune, and whether it has mint terms and opted in to future protocol changes.",
  Name: "The letters, packed into a single base-26 number.",
  Decimals: "How many decimal places one rune divides into.",
  Spacers: "Where the dots go. They are only for reading: two runes cannot share the same letters with different dots.",
  Symbol: "The Unicode character shown next to amounts.",
  Premine: "Units created for the etcher straight away.",
  "Per mint": "Units each mint transaction receives.",
  "Mint cap": "How many times the rune can be minted.",
  "Closes after": "Minting stops this many blocks after the etching.",
};

/** Returns the parsed etching, or the first problem and the field it belongs to. */
function build(f: Form): { etching: Etching; segments: Segment[] } | { error: string; field?: Field } {
  let field: Field | undefined;
  const read = (k: Field, d: number) => {
    field = k;
    const v = parseAmount(f[k] || "0", d);
    field = undefined;
    return v;
  };
  try {
    const divisibility = Number(read("decimals", 0));
    if (divisibility > 38) return { error: "Decimals must be 0–38", field: "decimals" };
    const amount = read("perMint", divisibility);
    const cap = read("cap", 0);
    const premine = read("premine", divisibility);
    const window = read("window", 0);
    const etching: Etching = {
      ...parseSpacedName(f.name),
      divisibility,
      symbol: f.symbol || undefined,
      premine,
      terms: amount && cap ? { amount, cap, ...(window ? { offsetEnd: window } : {}) } : undefined,
      turbo: f.turbo === "1",
    };
    if (!etching.name) field = "name";
    return { etching, segments: encodeEtching(etching) };
  } catch (e) {
    return { error: (e as Error).message, field };
  }
}

function CopyButton({ text, label, icon }: { text: () => string; label: string; icon?: React.ReactNode }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={async () => {
        setState(await navigator.clipboard.writeText(text()).then(() => "done" as const, () => "failed" as const));
        setTimeout(() => setState("idle"), 1_500);
      }}
    >
      {state === "done" ? <Check /> : (icon ?? <Copy />)} {state === "done" ? "Copied" : state === "failed" ? "Copy blocked" : label}
    </Button>
  );
}

function UnlockStatus({ name }: { name: string }) {
  const tip = useQuery({ queryKey: ["btc-tip"], queryFn: async () => (await api.get<{ height: number }>("/api/bitcoin/tip")).data.height, refetchInterval: 60_000 });
  if (!name) return null;
  const unlock = unlockHeight(name);
  const at = `block ${unlock.toLocaleString("en-US")}`;
  let text: string;
  let tone = "text-muted";
  if (tip.data === undefined) text = `${name.length} letters · allowed from ${at}${tip.isError ? " (current block height unavailable)" : ""}`;
  else if (unlock <= tip.data + 1) {
    text = `${name.length} letters · this length and spelling is unlocked on Bitcoin`;
    tone = "text-ok";
  } else {
    const days = ((unlock - tip.data) * 10) / 1440;
    text = `Locked until ${at}, about ${days < 1 ? "a day" : `${Math.ceil(days).toLocaleString("en-US")} days`} away. Add letters to use it sooner.`;
    tone = "text-warn";
  }
  return (
    <p className={cn("text-xs", tone)} data-testid="unlock-status">
      {text}{" "}
      <a className="inline-flex items-center gap-0.5 text-muted underline underline-offset-2 hover:text-fg" href={`https://ordinals.com/rune/${name}`} target="_blank" rel="noreferrer">
        Check if it&apos;s taken <ExternalLink className="size-3" />
      </a>
    </p>
  );
}

function Runestone({ segments, name }: { segments: Segment[]; name: string }) {
  const [active, setActive] = useState("Name");
  const seg = segments.find((s) => s.field === active) ?? segments[0]!;
  const script = toScriptHex(segments);
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Your runestone</CardTitle>
          <CardDescription>The exact {script.length / 2} bytes Bitcoin would store. Pick a piece to see what it does.</CardDescription>
        </div>
        <CopyButton text={() => script} label="Copy hex" />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-1 font-mono text-sm" data-testid="runestone" data-script={script}>
          {segments.map((s) => (
            <button
              key={s.field}
              type="button"
              aria-pressed={s.field === seg.field}
              aria-label={`${s.field}: ${s.hex}`}
              onClick={() => setActive(s.field)}
              onMouseEnter={() => setActive(s.field)}
              className={cn("max-w-full break-all rounded px-1.5 py-1 text-left", s.field === seg.field ? "bg-warn text-bg" : "bg-surface-2 text-fg hover:bg-border")}
            >
              {s.hex}
            </button>
          ))}
        </div>
        <div className="min-h-16 text-sm">
          <p className="break-all font-medium">{seg.field}: {seg.value}</p>
          <p className="text-muted">{EXPLAIN[seg.field]}</p>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted hover:text-fg">What it takes to etch this for real</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
            <li>Send a commit transaction to a Taproot output whose script contains the name commitment <code className="break-all text-fg">{commitmentHex(name) || "(empty)"}</code>.</li>
            <li>Wait until it has at least 6 confirmations, roughly an hour.</li>
            <li>Spend it in a reveal transaction that carries this runestone. If someone else etches the name first, yours fails and the fees are gone.</li>
          </ol>
          <p className="mt-2 text-muted">Rune Forge never signs or broadcasts anything. A wallet such as <code className="text-fg">ord</code> handles these steps; rehearse on signet or regtest first.</p>
        </details>
      </CardContent>
    </Card>
  );
}

export function Forge() {
  const [form, setForm] = useState<Form>(DEFAULTS);
  const [ready, setReady] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<SVGSVGElement>(null);

  // A shared link carries the whole design in its query string.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has("name")) {
      const f = { ...DEFAULTS };
      for (const k of Object.keys(f) as Field[]) f[k] = (q.get(k) ?? "").slice(0, 60);
      setForm({ ...f, name: sanitizeSpacedName(f.name), symbol: [...f.symbol][0] ?? "" });
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) window.history.replaceState(null, "", window.location.pathname + qs(form));
  }, [form, ready]);

  const set = (k: Field, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const result = useMemo(() => build(form), [form]);
  const good = "etching" in result ? result : null;
  const problem = "error" in result ? result : null;
  const { name, spacers } = parseSpacedName(form.name);
  const spaced = formatSpacedName({ name, spacers });
  const e = good?.etching;
  const show = (v: bigint | undefined) => (e ? formatAmount(v ?? 0n, e.divisibility) : "–");

  const onName = (el: HTMLInputElement) => {
    // Cleaning the text can shorten it, so put the caret back where the person was typing.
    const caret = sanitizeSpacedName(el.value.slice(0, el.selectionStart ?? undefined)).length;
    set("name", sanitizeSpacedName(el.value));
    requestAnimationFrame(() => nameRef.current?.setSelectionRange(caret, caret));
  };

  const field = (k: Field, label: string, hint?: string) => (
    <div>
      <Label htmlFor={`rune-${k}`}>{label}</Label>
      <Input id={`rune-${k}`} className="mt-1" inputMode="decimal" value={form[k]} placeholder={hint} aria-invalid={problem?.field === k} onChange={(ev) => set(k, ev.target.value)} />
    </div>
  );

  return (
    <>
      <PageHeader
        eyebrow="Bitcoin Runes"
        title="Rune Forge"
        description="Design a Bitcoin rune, see the bytes that would create it, then race bots to mint it. Nothing is signed or sent to Bitcoin."
        actions={
          <Button variant="secondary" size="sm" onClick={() => setForm((f) => ({ ...f, name: WORDS.map(pick).join("•"), symbol: pick(SYMBOLS) }))} data-testid="shuffle">
            <Dices /> Surprise me
          </Button>
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] gap-3">
                <div>
                  <Label htmlFor="rune-name">Name (press space for a dot)</Label>
                  <Input id="rune-name" ref={nameRef} value={form.name} onChange={(ev) => onName(ev.target)} autoComplete="off" spellCheck={false} className="mt-1 h-12 font-mono text-base sm:text-lg" aria-invalid={problem?.field === "name"} />
                </div>
                <div>
                  <Label htmlFor="rune-symbol">Symbol</Label>
                  <Input
                    id="rune-symbol"
                    value={form.symbol}
                    onChange={(ev) => set("symbol", [...ev.target.value].filter((c) => !/[\s\uFE0F\u200D]/.test(c)).at(-1) ?? "")}
                    className="mt-1 h-12 text-center text-xl"
                  />
                </div>
              </div>
              <UnlockStatus name={name} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {field("perMint", "Amount per mint")}
                {field("cap", "Number of mints")}
                {field("premine", "Premine for you")}
                {field("decimals", "Decimals")}
                {field("window", "Mint closes after (blocks)", "Never")}
                <div>
                  <Label htmlFor="rune-turbo">Turbo (opt in to upgrades)</Label>
                  <div className="mt-1 flex h-9 items-center">
                    <Switch id="rune-turbo" checked={form.turbo === "1"} onCheckedChange={(v) => set("turbo", v ? "1" : "")} />
                  </div>
                </div>
              </div>
              {problem && <p role="alert" className="text-sm text-danger">{problem.error}</p>}
            </CardContent>
          </Card>
          {good && <Runestone segments={good.segments} name={good.etching.name} />}
          <MintRace name={spaced} cap={e?.terms?.cap ?? 0n} perMint={e?.terms?.amount ?? 0n} divisibility={e?.divisibility ?? 0} />
        </div>
        <div className="order-first mx-auto w-full max-w-[340px] space-y-3 lg:sticky lg:top-20 lg:order-none">
          <RuneCard ref={cardRef} spaced={spaced} symbol={form.symbol || "¤"} supply={show(e && maxSupply(e))} perMint={show(e?.terms?.amount)} premine={show(e?.premine)} />
          <div className="flex flex-wrap gap-2">
            <CopyButton text={() => window.location.href} label="Copy link" icon={<Link2 />} />
            <Button variant="secondary" size="sm" disabled={!good} onClick={() => cardRef.current && void downloadCard(cardRef.current, name)}>
              <Download /> Save image
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
