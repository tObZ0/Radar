"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Assistant } from "@/components/assistant";
import { useActions } from "@/components/actions";
import { PermitFlow } from "@/components/permit-flow";
import { api, errorText, useAccountCtx, useConfig, useToast } from "@/components/providers";
import { FIELD, Plant } from "@/components/plant";
import { SignatureField } from "@/components/signature-field";
import { KindTag, Notice, PageHead } from "@/components/ui";
import { KIND_LABEL } from "@/lib/brand";
import { amount, price, toNum } from "@/lib/format";
import type { Kind } from "@/lib/math";
import type { PermitResponse, Suggestion } from "@/lib/types";
import { launchSchema, LIMITS } from "@/lib/validation";

const KINDS: [Kind, string][] = [
  ["taxfree", "80% of supply sells on a bonding curve and 20% is reserved for the pool. No tax at any point."],
  ["taxed", "The same curve. After graduation, pool trades pay a 1% to 5% tax that funds holder dividends."],
  ["fair", "1,000 shares at one fixed price for 50% of supply. The other 50% is reserved for the pool."],
];
const EMPTY = { kind: "taxfree" as Kind, name: "", symbol: "", description: "", website: "", image: null as string | null, quote: "OKB", buyTaxPct: 2, sellTaxPct: 2, walletLimitShares: 0 };

/** Fits an image inside 256 px so it can be stored with the launch metadata. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That file is not an image we can read."); });
  const size = 256, c = document.createElement("canvas"); c.width = c.height = size;
  const k = Math.max(size / bmp.width, size / bmp.height), w = bmp.width * k, h = bmp.height * k;
  c.getContext("2d")!.drawImage(bmp, (size - w) / 2, (size - h) / 2, w, h);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The image could not be processed."))), "image/webp", 0.85));
}

export default function Create() {
  const cfg = useConfig();
  const acct = useAccountCtx();
  const toast = useToast();
  const { launch, checkPermit } = useActions();
  const [f, setF] = useState(EMPTY);
  const [touched, setTouched] = useState(false);
  const [permit, setPermit] = useState<PermitResponse | null>(null);
  const [stage, setStage] = useState<"edit" | "signing" | "ready" | "sending" | "failed" | "done">("edit");
  const [verified, setVerified] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [issued, setIssued] = useState<string | null>(null);
  const review = useRef<HTMLElement>(null);
  const locked = stage === "signing" || stage === "sending" || stage === "done";
  // Editing anything after signing discards the permit: it would no longer match.
  const set = (p: Partial<typeof EMPTY>) => { if (locked) return; setF((x) => ({ ...x, ...p })); if (permit) { setPermit(null); setVerified(null); } setStage("edit"); setError(null); };
  const parsed = launchSchema.safeParse(f);
  const errs: Record<string, string> = {};
  if (!parsed.success) for (const i of parsed.error.issues) errs[String(i.path[0])] ??= i.message;
  const show = (k: string) => (touched ? errs[k] : undefined);
  const q = cfg.quotes.find((x) => x.symbol === f.quote) ?? cfg.quotes[0];
  const target = toNum(q.target);

  useEffect(() => {
    if (!permit) return;
    const tick = () => setLeft(Math.max(0, permit.expiresAt - Math.floor(Date.now() / 1000)));
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t);
  }, [permit]);
  const expired = !!permit && left === 0 && permit.expiresAt * 1000 < Date.now();

  const requestPermit = async () => {
    setTouched(true); setError(null);
    if (!parsed.success) { document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(); return; }
    try {
      await acct.ensureSession(); setStage("signing"); setPermit(null); setVerified(null);
      const p = await api<PermitResponse>("/api/permits", { json: parsed.data });
      // Check the signature here before trusting it, then ask the contract the same question.
      const { hashTerms, permitDigest, verifyDigest } = await import("@/lib/permit");
      const t = { ...p.terms, target: BigInt(p.terms.target) };
      const local = verifyDigest(permitDigest({ chainId: cfg.chainId, gate: cfg.gate, factory: cfg.factory }, hashTerms(t), p.permitId, BigInt(p.expiresAt)), p.signature, p.publicKey);
      const same = p.terms.name === parsed.data.name && p.terms.symbol === parsed.data.symbol && p.terms.creator.toLowerCase() === acct.address?.toLowerCase();
      const onchain = cfg.mode === "demo" ? true : await checkPermit(p);
      setPermit(p); setVerified(local && same && onchain); setStage("ready");
      setTimeout(() => review.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) { setStage("edit"); if (acct.address) setError(errorText(e)); }
  };
  const submit = async () => {
    if (!permit) return;
    setStage("sending"); setError(null);
    try { const r = await launch(permit); setIssued(r.token); setStage("done"); toast(`${f.name} is live.`, "good"); }
    catch (e) { setStage("failed"); setError(errorText(e)); }
  };
  const apply = (s: Suggestion) => { set({ name: s.name, symbol: s.symbol, description: s.description, kind: s.launchType, quote: s.quote, ...(s.launchType === "taxed" ? { buyTaxPct: s.buyTaxPct, sellTaxPct: s.sellTaxPct } : {}), walletLimitShares: s.walletLimitShares }); setTouched(true); };
  const filled = [f.name, f.symbol, f.description.length >= 20, f.image, touched].filter(Boolean).length;
  const grown = stage === "done" ? 1 : permit ? 0.85 : 0.15 + filled * 0.12;
  const flow = ({ edit: ["todo", "todo", "todo", "todo"], signing: ["now", "todo", "todo", "todo"], ready: [verified ? "done" : "failed", "todo", "todo", "todo"], sending: ["done", "now", "now", "todo"], failed: ["done", "done", "failed", "todo"], done: ["done", "done", "done", "done"] } as const)[stage];

  return (
    <>
      <PageHead title="Create a launch">Settings are fixed once the launch is issued. There is no listing fee; {cfg.mode === "demo" ? "in demo mode nothing is sent to a chain." : "you pay only the network fee."} <a href="#assistant-panel" className="link text-ink">Get a draft from the launch assistant</a></PageHead>
      <fieldset disabled={locked} className="grid gap-3.5 md:grid-cols-3 mb-4">
        <legend className="sr-only">Launch type</legend>
        {KINDS.map(([k, text]) => (
          <label key={k} className={`card p-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 cursor-pointer transition-colors has-focus-visible:outline-2 outline-plum outline-offset-2 ${f.kind === k ? "!border-plum !bg-plum-tint" : "hover:border-soft"}`}>
            <span><span className="font-semibold text-[17px] block">{KIND_LABEL[k]}</span><span className="text-soft text-[14px]">{text}</span></span>
            <input type="radio" name="kind" className="size-4 mt-1 accent-plum" checked={f.kind === k} onChange={() => set({ kind: k })} />
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_420px] items-start">
        <div className="grid gap-4 min-w-0">
        <form id="launch-form" className="grid gap-4 min-w-0" noValidate onSubmit={(e) => { e.preventDefault(); void requestPermit(); }}>
          {f.kind !== "taxfree" && <fieldset disabled={locked} className="card p-5 [&>div]:!mt-0">
            <legend className="sr-only">Launch settings</legend>
            {f.kind === "taxed" && (
              <div className="grid grid-cols-2 gap-4 mt-4">
                {([["buyTaxPct", "Buy tax"], ["sellTaxPct", "Sell tax"]] as const).map(([k, label]) => <label key={k}><span className="font-medium text-[14px]">{label}</span><select className="field mt-1" value={f[k]} onChange={(e) => set({ [k]: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}%</option>)}</select></label>)}
                <p className="col-span-2 text-soft text-[14px]">Charged only on pool trades after graduation. {100 - cfg.platformTaxBps / 100}% of it is paid to holders in {f.quote}; {cfg.platformTaxBps / 100}% goes to the platform.</p>
              </div>
            )}
            {f.kind === "fair" && <div className="mt-4"><Field label="Wallet limit in shares (0 for none)" error={show("walletLimitShares")}>{(p) => <input {...p} className="field" type="number" min={0} max={1000} value={f.walletLimitShares} onChange={(e) => set({ walletLimitShares: Number(e.target.value) })} />}</Field></div>}
          </fieldset>}
          <fieldset disabled={locked} className="card p-5 grid gap-4">
            <legend className="sr-only">Project details</legend><h2 className="text-[18px]">Project</h2>
            <div className="grid sm:grid-cols-[1fr_160px] gap-4">
              <Field label="Name" error={show("name")}>{(p) => <input {...p} className="field" maxLength={LIMITS.name} value={f.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
              <Field label="Ticker" error={show("symbol")}>{(p) => <input {...p} className="field uppercase" maxLength={LIMITS.symbol} value={f.symbol} onChange={(e) => set({ symbol: e.target.value.toUpperCase() })} />}</Field>
            </div>
            <Field label="Description" error={show("description")} note={`${f.description.length} of ${LIMITS.description}`}>{(p) => <textarea {...p} className="field" rows={4} maxLength={LIMITS.description} value={f.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
            <Field label="Website (optional)" error={show("website")}>{(p) => <input {...p} className="field" type="url" maxLength={200} placeholder="https://" value={f.website} onChange={(e) => set({ website: e.target.value })} />}</Field>
            <div>
              <span className="font-medium text-[14px]" id="img-label">Image (optional)</span>
              <div className="flex items-center gap-4 mt-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {f.image ? <img src={`/api/images/${f.image}`} alt="Your project image" className="w-16 h-16 rounded-[6px] object-cover" /> : <div className="w-16 h-16 rounded-[6px] bg-sunken" />}
                <label className="btn btn-quiet btn-small cursor-pointer focus-within:outline-2 focus-within:outline-plum">{uploading ? "Uploading" : f.image ? "Replace" : "Choose image"}
                  <input type="file" className="sr-only" aria-labelledby="img-label" accept="image/png,image/jpeg,image/webp" onChange={async (e) => {
                    const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
                    setUploading(true);
                    try { await acct.ensureSession(); const b = await shrink(file); set({ image: (await api<{ hash: string }>("/api/images", { body: b, type: b.type })).hash }); }
                    catch (x) { toast(errorText(x), "bad"); } finally { setUploading(false); }
                  }} /></label>
                {f.image && <button type="button" className="link text-[14px]" onClick={() => set({ image: null })}>Remove</button>}
              </div>
              <p className="text-soft text-[13px] mt-1">PNG, JPEG or WebP. Cropped to a square.</p>
            </div>
          </fieldset>

          <fieldset disabled={locked} className="card p-5">
            <legend className="sr-only">Pricing</legend><h2 className="text-[18px] mb-3">Priced in</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {cfg.quotes.map((x) => <label key={x.symbol} className={`rounded-[6px] border p-3 cursor-pointer ${f.quote === x.symbol ? "border-plum bg-plum-tint" : "border-line hover:border-soft"}`}><input type="radio" name="quote" className="sr-only peer" checked={f.quote === x.symbol} onChange={() => set({ quote: x.symbol })} /><span className="font-semibold block peer-focus-visible:underline">{x.symbol}</span><span className="text-soft text-[13px]">{x.kind === "okb" ? "Native token" : `xStock${x.mock ? cfg.mode === "demo" ? ", example" : ", test token" : ""}`}</span></label>)}
            </div>
            <p className="text-soft text-[14px] mt-3">{f.kind === "fair" ? `Each share costs ${amount(target / 1000)} ${q.symbol} plus the 1% fee. The sale raises ${amount(target)} ${q.symbol}.` : `The curve starts at ${price(target / 3 / (3.2e9 / 3))} ${q.symbol} per token, ends 16 times higher, and raises ${amount(target)} ${q.symbol}.`}</p>
          </fieldset>

        </form>
          <div id="assistant-panel" className="scroll-mt-20">
          <Assistant draft={{ name: f.name, symbol: f.symbol, description: f.description, launchType: f.kind, quote: f.quote, buyTaxPct: f.kind === "taxed" ? f.buyTaxPct : 0, sellTaxPct: f.kind === "taxed" ? f.sellTaxPct : 0, walletLimitShares: f.kind === "fair" ? f.walletLimitShares : 0 }} onApply={apply} />
          </div>
        </div>
        <div className="min-w-0 h-full">
          <section className="card overflow-hidden lg:sticky lg:top-20" aria-label="Launch preview" data-testid="preview">
            <div className={`${FIELD[f.kind]} h-48 pt-5 overflow-hidden transition-colors duration-500`}><Plant seed={permit?.token ?? `${f.name}${f.symbol}`} kind={f.kind} progress={grown} bloom={stage === "done"} wilt={stage === "failed" || verified === false} rows={14} className="mx-auto h-full" /></div>
            <div className="p-5">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold text-[20px] leading-tight break-words">{f.name || "Your launch"}</p><p className="text-soft text-[14px]">{f.symbol || "Ticker"}</p></div><KindTag kind={f.kind} /></div>
              <p className="text-soft text-[13px] mt-2">{stage === "done" ? "Issued." : permit ? "Grown from its token address." : "The plant grows as you fill in the form. Signing settles its final shape."}</p>
              <div className="flex h-2 gap-0.5 mt-4" aria-hidden><span className="bg-plum" style={{ width: f.kind === "fair" ? "50%" : "80%" }} /><span className="bg-[#5a4865] flex-1" /></div>
              <div className="flex justify-between text-[13px] mt-1.5"><span className="text-plum">{f.kind === "fair" ? "50% sold as shares" : "80% sold on the curve"}</span><span className="text-soft">{f.kind === "fair" ? "50%" : "20%"} for the pool</span></div>
              <dl className="mt-3 text-[14px] divide-y divide-line">
                {([["Total supply", "1,000,000,000"], ["Raise target", `${amount(target)} ${q.symbol}`], ["Trading fee until graduation", "1%"], ["Tax after graduation", f.kind === "taxed" ? `${f.buyTaxPct}% buy, ${f.sellTaxPct}% sell` : "None"], ["Listing fee", "None"], ["Permit", "ML-DSA-65"]]).map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-soft">{k}</dt><dd className="font-medium text-right">{v}</dd></div>)}
              </dl>
              <div className="grid gap-3 mt-3 empty:hidden">
          {error && stage === "edit" && <Notice tone="bad">{error}</Notice>}
          {cfg.mode === "chain" && acct.wrongNetwork && <Notice tone="warn">Switch your wallet to {cfg.chainName} first.</Notice>}
          {(stage === "edit" || stage === "signing") && <button form="launch-form" className="btn btn-primary w-full" disabled={stage === "signing" || (cfg.mode === "chain" && acct.wrongNetwork)}>{stage === "signing" ? "Signing your terms" : acct.address ? "Request permit" : "Connect wallet to continue"}</button>}
          {touched && !parsed.success && stage === "edit" && <p className="text-rust text-[14px]">Fix the fields marked above to continue.</p>}
              </div>
            </div>
          </section>
        </div>
      </div>

      <section ref={review} className="card p-5 mt-4 scroll-mt-20" aria-labelledby="permit-status" data-testid="permit-status">
        <h2 id="permit-status" className="text-[20px] mb-5">Permit status</h2>
        <PermitFlow config={cfg} states={[...flow]} />
        {permit && (
          <div className="grid gap-6 md:grid-cols-2 mt-7 pt-6 border-t border-line">
            <div>
              <dl className="text-[14px] grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5">
                <dt className="text-soft">Terms</dt><dd>{f.name} ({f.symbol}), {KIND_LABEL[f.kind]}{f.kind === "taxed" ? `, ${f.buyTaxPct}% buy and ${f.sellTaxPct}% sell tax` : ""}{f.kind === "fair" && f.walletLimitShares ? `, ${f.walletLimitShares} shares per wallet` : ""}, priced in {f.quote}</dd>
                <dt className="text-soft">Token address</dt><dd className="font-mono text-[13px] break-all">{permit.token}</dd>
                <dt className="text-soft">Signed digest</dt><dd className="font-mono text-[13px] break-all">{permit.digest}</dd>
                <dt className="text-soft">Expires</dt><dd>{stage === "done" ? "Used" : expired ? "Expired" : `in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</dd>
              </dl>
              <p className="text-soft text-[14px] mt-3">Editing any field above discards this permit.</p>
              <div className="mt-4 grid gap-3">
                {verified === false && <Notice tone="bad">This permit failed verification, so it was not sent. Request a new one.</Notice>}
                {error && stage !== "edit" && <Notice tone="bad">{error}</Notice>}
                {stage === "done" && issued ? <Link href={`/token/${issued}`} className="btn btn-primary">Open the token page</Link>
                  : expired || verified === false ? <button className="btn btn-primary" onClick={requestPermit}>Request a new permit</button>
                  : <button className="btn btn-primary" disabled={stage === "sending"} onClick={submit}>{stage === "sending" ? (cfg.mode === "demo" ? "Checking the permit" : "Check your wallet") : stage === "failed" ? "Try again" : "Issue launch"}</button>}
              </div>
            </div>
            <figure><SignatureField signature={permit.signature} ok={verified !== false && stage !== "failed"} /><figcaption className="text-soft text-[13px] mt-2">Your permit&apos;s signature: 3,309 bytes, one mark each.</figcaption></figure>
          </div>
        )}
      </section>
    </>
  );
}
function Field({ label, error, note, children }: { label: string; error?: string; note?: string; children: (p: { "aria-invalid": boolean; "aria-describedby": string | undefined }) => React.ReactNode }) {
  const id = `e-${label.replace(/\W/g, "")}`;
  return <label className="block min-w-0"><span className="flex justify-between text-[14px] mb-1"><span className="font-medium">{label}</span>{note && <span className="text-soft">{note}</span>}</span>{children({ "aria-invalid": !!error, "aria-describedby": error ? id : undefined })}{error && <span id={id} className="text-rust text-[14px] block mt-1">{error}</span>}</label>;
}
