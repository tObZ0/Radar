"use client";
/**
 * Launch flow: form → Generate Qseal → Launch on Pump.fun → success page.
 *
 * The seal binds the coin's metadata, the creator wallet and the (pre-generated) mint address.
 * If any of those change after sealing, the seal is discarded and must be regenerated.
 */
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Keypair } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { LIMITS, PAIR } from "@/lib/config";
import { launchCoin, type LaunchStep } from "@/lib/launch";
import { saveLaunch } from "@/lib/launches";
import {
  LEN, N, W, buildCertificate, commitmentDigest, generateKeypair, randomBytes, sha256Hex, shortFingerprint, sign, toHex, wipe,
  type CoinCommitment, type SealResult,
} from "@/lib/seal";
import { Scramble } from "./motion/Scramble";
import { SealRosette } from "./SealRosette";
import { CopyField } from "./CopyField";
import { SealVisual } from "./SealVisual";
import { WalletButton } from "./WalletButton";

interface Form {
  name: string;
  symbol: string;
  description: string;
  website: string;
  twitter: string;
  telegram: string;
  devBuySol: string;
}

const EMPTY: Form = { name: "", symbol: "", description: "", website: "", twitter: "", telegram: "", devBuySol: "0" };

const STEP_LABEL: Record<LaunchStep, string> = {
  upload: "Uploading image and metadata to IPFS",
  build: "Building Pump.fun create transaction",
  seal: "Attaching Qseal memo",
  sign: "Waiting for wallet signature",
  send: "Sending transaction",
  confirm: "Confirming on Solana",
  done: "Launched",
};
const STEP_ORDER: LaunchStep[] = ["upload", "build", "seal", "sign", "send", "confirm"];

/** One line of the sealing ceremony log. Each line reports work that actually just ran. */
interface CeremonyLine {
  label: string;
  value: string;
  tone?: "btc" | "q" | "ok";
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Sealed {
  result: SealResult;
  mint: Keypair;
  /** Snapshot of inputs the seal covers; edits after sealing invalidate it. */
  snapshot: string;
  stats: { hashes: number; ms: number };
}

export function LaunchForm() {
  const { connection } = useConnection();
  const { publicKey, signTransaction, connected } = useWallet();
  const router = useRouter();

  const [form, setForm] = useState<Form>(EMPTY);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imageHash, setImageHash] = useState<string>("");
  const [sealed, setSealed] = useState<Sealed | null>(null);
  const [sealing, setSealing] = useState(false);
  const [ceremony, setCeremony] = useState<CeremonyLine[]>([]);
  const [step, setStep] = useState<LaunchStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Hash the image as soon as it is chosen; the hash goes into the commitment.
  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    setPreview(url);
    image.arrayBuffer().then((b) => setImageHash(sha256Hex(new Uint8Array(b))));
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const snapshot = useMemo(
    () => JSON.stringify([form.name.trim(), form.symbol.trim(), form.description.trim(), imageHash, publicKey?.toBase58() ?? ""]),
    [form.name, form.symbol, form.description, imageHash, publicKey],
  );
  const stale = sealed !== null && sealed.snapshot !== snapshot;

  const problems = useMemo(() => {
    const p: string[] = [];
    if (!form.name.trim()) p.push("Name is required");
    if (!/^[A-Z0-9]{1,10}$/.test(form.symbol.trim())) p.push("Ticker must be 1–10 letters or digits");
    if (!form.description.trim()) p.push("Description is required");
    if (!image) p.push("Image is required");
    else if (!imageHash) p.push("Hashing image…");
    if (!connected) p.push("Connect a wallet");
    const buy = Number(form.devBuySol);
    if (!Number.isFinite(buy) || buy < 0 || buy > 50) p.push("Dev buy must be between 0 and 50 SOL");
    return p;
  }, [form, image, imageHash, connected]);

  function onFile(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/gif", "image/webp"].includes(f.type)) return setError("Image must be PNG, JPEG, GIF or WebP.");
    if (f.size > LIMITS.imageBytes) return setError("Image must be 4 MB or smaller.");
    setImageHash("");
    setImage(f);
  }

  /**
   * Seal ceremony. The cryptography is fast (a few ms), so each stage runs for real and the log
   * line appears with a short pause after it, so the user can follow what was done.
   */
  async function generate() {
    if (!publicKey || problems.length) return;
    setError(null);
    setSealing(true);
    setSealed(null);
    const lines: CeremonyLine[] = [];
    const log = async (l: CeremonyLine, wait = 320) => {
      lines.push(l);
      setCeremony([...lines]);
      await pause(reduceMotion() ? 0 : wait);
    };
    const t0 = performance.now();

    const secretSeed = randomBytes(N), pubSeed = randomBytes(N);
    await log({ label: "Drew 64 bytes of entropy", value: `pubSeed ${toHex(pubSeed).slice(0, 20)}…`, tone: "q" });

    const mint = Keypair.generate();
    await log({ label: "Reserved mint address", value: mint.publicKey.toBase58() });

    const kp = generateKeypair(secretSeed, pubSeed);
    await log({ label: `Hashed ${LEN} chains × ${W - 1} steps`, value: `${(LEN * (W - 1)).toLocaleString()} SHA-256 calls → public key`, tone: "q" }, 420);

    await log({ label: "Computed fingerprint", value: shortFingerprint(toHex(kp.fingerprint)), tone: "btc" });

    const commitment: CoinCommitment = {
      v: 1,
      name: form.name.trim(),
      symbol: form.symbol.trim(),
      description: form.description.trim(),
      imageSha256: imageHash,
      pair: PAIR.symbol,
      pairMint: PAIR.mint,
      creator: publicKey.toBase58(),
      mint: mint.publicKey.toBase58(),
      sealedAt: new Date().toISOString(),
    };
    const digest = commitmentDigest(commitment);
    await log({ label: "Committed to coin metadata", value: `digest ${toHex(digest).slice(0, 20)}…` });

    const { signature, digits } = sign(kp, digest);
    const revealed = digits.reduce((a, b) => a + b, 0);
    await log({ label: "Signed the commitment", value: `revealed ${revealed} chain steps`, tone: "btc" });

    wipe(kp);
    await log({ label: "Wiped the secret seed", value: "0000000000000000… · one-time key retired", tone: "ok" }, 260);

    const result: SealResult = { digits, certificate: buildCertificate(kp, commitment, digest, signature) };
    const hashes = LEN + LEN * (W - 1) + revealed + 2;
    setSealed({ result, mint, snapshot, stats: { hashes, ms: performance.now() - t0 } });
    setSealing(false);
  }

  async function launch() {
    if (!sealed || stale || !publicKey || !signTransaction || !image) return;
    setError(null);
    try {
      const out = await launchCoin({
        connection,
        owner: publicKey,
        signTransaction,
        mint: sealed.mint,
        name: form.name.trim(),
        symbol: form.symbol.trim(),
        description: form.description.trim(),
        image,
        website: form.website.trim() || undefined,
        twitter: form.twitter.trim() || undefined,
        telegram: form.telegram.trim() || undefined,
        devBuySol: Number(form.devBuySol) || 0,
        certificate: sealed.result.certificate,
        onStep: setStep,
      });
      saveLaunch({
        mint: out.mint,
        signature: out.signature,
        name: form.name.trim(),
        symbol: form.symbol.trim(),
        image: out.image,
        metadataUri: out.metadataUri,
        certificate: sealed.result.certificate,
        launchedAt: new Date().toISOString(),
      });
      router.push(`/launch/success?mint=${out.mint}`);
    } catch (e) {
      const msg = (e as Error).message ?? String(e);
      setError(/reject|denied|cancel/i.test(msg) ? "Signature request was declined in the wallet." : msg);
      setStep(null);
    }
  }

  const busy = sealing || (step !== null && step !== "done");
  const input = "w-full rounded-xl border border-line bg-panel-2 px-3.5 py-2.5 text-sm outline-none transition focus:border-btc/60 disabled:opacity-60";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      {/* ---------- Left: coin details ---------- */}
      <div className="spot rounded-2xl border border-line bg-panel p-5 sm:p-6">
        <h2 className="text-lg font-medium">Coin details</h2>
        {!connected && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-btc/30 bg-btc-soft p-4 text-sm">
            <span>Connect a Solana wallet to seal and launch.</span>
            <WalletButton />
          </div>
        )}
        <div className="mt-5 grid gap-4">
          <Field id="f-name" label="Token name" hint={`${form.name.length}/${LIMITS.name}`}>
            <input id="f-name" className={input} value={form.name} maxLength={LIMITS.name} disabled={busy} onChange={(e) => set("name", e.target.value)} placeholder="Satoshi's Lattice" />
          </Field>
          <Field id="f-symbol" label="Ticker" hint="A–Z, 0–9">
            <input
              id="f-symbol"
              className={`${input} font-mono uppercase`}
              value={form.symbol}
              maxLength={LIMITS.symbol}
              disabled={busy}
              onChange={(e) => set("symbol", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              placeholder="LATTICE"
            />
          </Field>
          <Field id="f-desc" label="Description" hint={`${form.description.length}/${LIMITS.description}`}>
            <textarea id="f-desc" className={input} rows={4} maxLength={LIMITS.description} disabled={busy} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="What is this coin about?" />
          </Field>
          <Field label="Image" hint="PNG, JPEG, GIF or WebP · max 4 MB">
            <div
              role="button"
              tabIndex={0}
              aria-label="Choose token image"
              onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !busy) { e.preventDefault(); fileRef.current?.click(); } }}
              className="flex cursor-pointer items-center gap-4 rounded-xl border border-dashed border-line bg-panel-2 p-3 hover:border-btc/50"
              onClick={() => !busy && fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (!busy) onFile(e.dataTransfer.files[0]); }}
            >
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Token image preview" className="h-16 w-16 rounded-lg object-cover" />
              ) : (
                <div className="grid h-16 w-16 place-items-center rounded-lg bg-line text-xl text-muted">+</div>
              )}
              <div className="min-w-0 text-sm">
                <p>{image ? image.name : "Click or drop an image"}</p>
                {imageHash && <p className="truncate font-mono text-xs text-muted">sha256 {imageHash.slice(0, 24)}…</p>}
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
          </Field>
          <Field label="Pair" hint="Locked for v1">
            <div className="flex items-center justify-between rounded-xl border border-line bg-panel-2 px-3.5 py-2.5 text-sm">
              <span className="inline-flex items-center gap-2">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-btc text-[10px] font-bold text-ink">₿</span>
                {PAIR.symbol} <span className="text-muted">· {PAIR.name}</span>
              </span>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-label="Locked"><path d="M4 7V5a4 4 0 118 0v2h1v8H3V7h1zm2 0h4V5a2 2 0 10-4 0v2z" fill="#8b96a8" /></svg>
            </div>
          </Field>
          <details className="group rounded-xl border border-line bg-panel-2 px-3.5 py-2.5 text-sm">
            <summary className="cursor-pointer text-muted group-open:mb-3">Links and dev buy (optional)</summary>
            <div className="grid gap-3">
              <input className={input} aria-label="Website" placeholder="Website https://…" value={form.website} disabled={busy} onChange={(e) => set("website", e.target.value)} />
              <input className={input} aria-label="X / Twitter" placeholder="X / Twitter https://x.com/…" value={form.twitter} disabled={busy} onChange={(e) => set("twitter", e.target.value)} />
              <input className={input} aria-label="Telegram" placeholder="Telegram https://t.me/…" value={form.telegram} disabled={busy} onChange={(e) => set("telegram", e.target.value)} />
              <label className="grid gap-1">
                <span className="text-xs text-muted">Initial dev buy (SOL). Pump.fun creation and network fees apply on top.</span>
                <input className={input} type="number" min={0} max={50} step="0.01" value={form.devBuySol} disabled={busy} onChange={(e) => set("devBuySol", e.target.value)} />
              </label>
            </div>
          </details>
        </div>
      </div>

      {/* ---------- Right: seal + launch ---------- */}
      <div className="flex flex-col gap-6">
        <div className={`rounded-2xl border bg-panel p-5 sm:p-6 ${sealed && !stale ? "glow-q border-q/40" : "border-line"}`}>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium">Qseal</h2>
            <span className={`font-mono text-xs ${sealed && !stale ? "text-ok" : "text-muted"}`}>
              {sealing ? "sealing…" : sealed && !stale ? "sealed · secret wiped" : stale ? "inputs changed" : "not sealed"}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            A one-time SHA-256 hash-chain keypair, created in this browser, signs your coin&apos;s name, ticker, description,
            image hash, pair, creator wallet and mint address.
          </p>
          <div className="mt-5">
            <SealVisual key={sealed?.result.certificate.fingerprint ?? "none"} digits={sealed && !stale ? sealed.result.digits : null} idle={sealing} slow />
          </div>

          {sealing && (
            <ol className="mt-5 space-y-1.5 rounded-xl border border-line bg-panel-2 p-4 font-mono text-xs" aria-live="polite">
              {ceremony.map((l, i) => (
                <li key={i} className="line-in flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="text-muted"><span className="text-ok">✓</span> {l.label}</span>
                  <Scramble
                    value={l.value}
                    duration={350}
                    className={`truncate ${l.tone === "btc" ? "text-btc" : l.tone === "q" ? "text-q" : l.tone === "ok" ? "text-ok" : ""}`}
                  />
                </li>
              ))}
              <li className="flex items-center gap-2 text-muted"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-btc" /> working…</li>
            </ol>
          )}

          {sealed && !stale ? (
            <div className="mt-5 space-y-3">
              <div className="flex flex-col items-center gap-4 rounded-xl border border-btc/40 bg-btc-soft p-4 sm:flex-row">
                <SealRosette digits={sealed.result.digits} fingerprint={sealed.result.certificate.fingerprint} size={132} stamp />
                <div className="min-w-0 text-center sm:text-left">
                  <p className="text-xs text-muted">Seal fingerprint</p>
                  <p className="mt-1 whitespace-nowrap font-mono text-lg font-semibold tracking-wide text-btc sm:text-xl">
                    <Scramble value={shortFingerprint(sealed.result.certificate.fingerprint)} duration={900} />
                  </p>
                  <p className="mt-2 text-xs text-muted">This emblem is drawn from your signature. No two seals share it.</p>
                </div>
              </div>
              <CopyField label="Full public-key fingerprint (SHA-256)" value={sealed.result.certificate.fingerprint} />
              <CopyField label="Mint address (reserved for this seal)" value={sealed.mint.publicKey.toBase58()} />
              <p className="font-mono text-xs text-muted">
                {sealed.stats.hashes.toLocaleString()} SHA-256 hashes · signature {LEN} × 32 bytes · secret wiped
              </p>
            </div>
          ) : stale ? (
            <p className="mt-5 rounded-xl border border-btc/30 bg-btc-soft p-3 text-sm">
              You edited the coin after sealing. Generate a new Qseal so the seal matches what launches.
            </p>
          ) : null}

          <button
            onClick={generate}
            disabled={busy || problems.length > 0}
            className="sheen mt-5 h-11 w-full rounded-xl border border-q/50 bg-q-soft text-sm font-semibold text-q transition hover:bg-q/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sealing ? "Generating…" : sealed ? "Regenerate Qseal" : "Generate Qseal"}
          </button>
          {problems.length > 0 && !busy && <p className="mt-2 text-xs text-muted">{problems[0]}</p>}
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-line bg-panel p-5 sm:p-6">
          {step && (
            <div className="absolute inset-x-0 top-0 h-0.5 bg-line">
              <div
                className="h-full bg-gradient-to-r from-btc to-q transition-[width] duration-700 ease-out"
                style={{ width: `${step === "done" ? 100 : ((STEP_ORDER.indexOf(step) + 0.5) / STEP_ORDER.length) * 100}%` }}
              />
            </div>
          )}
          <h2 className="text-lg font-medium">Launch</h2>
          <p className="mt-1 text-sm text-muted">
            Creates the coin on Pump.fun and records the seal fingerprint in an on-chain memo, in one transaction signed by your wallet.
          </p>
          {step && (
            <ol className="mt-4 space-y-2 text-sm">
              {STEP_ORDER.map((s) => {
                const idx = STEP_ORDER.indexOf(s), cur = STEP_ORDER.indexOf(step as LaunchStep);
                const state = step === "done" || idx < cur ? "done" : idx === cur ? "active" : "todo";
                return (
                  <li key={s} className={`flex items-center gap-2 ${state === "todo" ? "text-muted/60" : ""}`}>
                    <span className={`h-2 w-2 rounded-full ${state === "done" ? "bg-ok" : state === "active" ? "pulse-dot bg-btc" : "bg-line"}`} />
                    {STEP_LABEL[s]}
                  </li>
                );
              })}
            </ol>
          )}
          {error && <p className="mt-4 rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad">{error}</p>}
          <button
            onClick={launch}
            disabled={!sealed || stale || busy || !connected}
            className="sheen glow-btc mt-5 h-12 w-full rounded-xl bg-btc text-sm font-semibold text-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
          >
            {busy && step ? STEP_LABEL[step] + "…" : "Launch on Pump.fun"}
          </button>
          {!sealed && <p className="mt-2 text-xs text-muted">Generate a Qseal first.</p>}
        </div>
      </div>
    </div>
  );
}

function reduceMotion(): boolean {
  return typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Field({ id, label, hint, children }: { id?: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between text-sm">
        {id ? <label htmlFor={id}>{label}</label> : <span>{label}</span>}
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
