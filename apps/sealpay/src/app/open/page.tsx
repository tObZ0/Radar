"use client";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Envelope } from "@/components/envelope";
import { Flecks } from "@/components/flecks";
import { Letter } from "@/components/letter";
import { Nav } from "@/components/site";
import { WalletButton } from "@/components/wallet";
import { USDC_MINT, explorerTx } from "@/lib/config";
import { type EnvelopeState, type LinkData, decimalsOf, envelopeKeypair, formatUnits, openEnvelope, parseEnvelopeHash, readEnvelope } from "@/lib/envelope";
import { friendlyError } from "@/lib/errors";
import { type PacketLink, parsePacketHash } from "@/lib/packet";
import { PacketOpen } from "@/components/packet-open";
import { TimedOpen } from "@/components/timed-open";
import { EvmOpen } from "@/components/evm-open";
import { BtcOpen } from "@/components/btc-open";
import { ShareCardButton } from "@/components/share-card";
import { parseTimedHash } from "@/lib/timelock";

export default function OpenPage() {
  // A timed link carries `t=` (unlocks into one of the others); a group envelope `p=`; a single envelope `k=`.
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => { setHash(window.location.hash); }, []);
  const timed = useMemo(() => (hash ? parseTimedHash(hash) : null), [hash]);
  const packet = useMemo<PacketLink | null>(() => (hash ? parsePacketHash(hash) : null), [hash]);
  if (hash === null) return <Shell><div className="py-24" /></Shell>;
  if (timed) return <Shell><TimedOpen link={timed} onUnlocked={setHash} /></Shell>;
  if (packet) return <Shell><PacketOpen link={packet} /></Shell>;
  const single = parseEnvelopeHash(hash);
  if (single?.chain === "base") return <Shell><EvmOpen data={single} /></Shell>;
  if (single?.chain === "bitcoin") return <Shell><BtcOpen data={single} /></Shell>;
  return <SingleOpen hash={hash} />;
}

function SingleOpen({ hash }: { hash: string }) {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();
  const [data, setData] = useState<LinkData | null | undefined>(undefined);
  const [state, setState] = useState<EnvelopeState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"wallet" | "paste">("wallet");
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ signature: string; to: string } | null>(null);
  const [w, setW] = useState(520);

  useEffect(() => {
    const f = () => setW(Math.min(540, window.innerWidth - 40));
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);
  useEffect(() => { setData(parseEnvelopeHash(hash)); }, [hash]);
  const kp = useMemo(() => (data ? envelopeKeypair(data.seed) : null), [data]);

  useEffect(() => {
    if (!kp) return;
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const st = await readEnvelope(connection, kp.publicKey, USDC_MINT);
        if (off) return;
        setState(st); setLoadError(null);
        if (st.status === "empty") timer = setTimeout(load, 4000); // the sender may still be sealing it
      } catch (e) {
        if (off) return;
        setLoadError(friendlyError(e)); timer = setTimeout(load, 5000);
      }
    };
    load();
    return () => { off = true; clearTimeout(timer); };
  }, [kp, connection]);

  const recipient = useMemo(() => {
    if (mode === "wallet") return publicKey ?? null;
    try { const k = new PublicKey(pasted.trim()); return PublicKey.isOnCurve(k.toBytes()) ? k : null; } catch { return null; }
  }, [mode, publicKey, pasted]);

  async function claim() {
    if (!kp || !recipient) return;
    setBusy(true); setError(null);
    try {
      const res = await openEnvelope(connection, kp, recipient, USDC_MINT);
      setDone({ signature: res.signature, to: recipient.toBase58() });
    } catch (e) {
      setError(friendlyError(e));
      readEnvelope(connection, kp.publicKey, USDC_MINT).then(setState).catch(() => {});
    } finally { setBusy(false); }
  }

  const sealed = state?.status === "sealed" ? state : null;
  const shownOpen = open || state?.status === "opened";
  const amount = sealed ? formatUnits(sealed.units, decimalsOf(sealed.asset), sealed.asset === "SOL" ? 4 : 2) : "";

  if (data === null) {
    return (
      <Shell>
        <div className="mx-auto max-w-md py-24 text-center">
          <h1 className="font-serif text-5xl">This isn&apos;t a Sealpay envelope.</h1>
          <p className="mt-4 text-muted">The link may be incomplete. Ask the sender to copy the whole link again; the part after the # matters.</p>
          <Link href="/" className="mt-8 inline-block text-brass hover:underline">What is Sealpay?</Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-24 pt-4 text-center">
        <div className="eyebrow">{data?.to ? `For ${data.to}` : "A sealed envelope"}</div>
        <h1 className="rise mt-3 font-serif text-[clamp(40px,7vw,72px)] leading-none">
          {done ? "It's yours." : state?.status === "opened" ? "Already opened." : data?.from ? <>{data.from} sent you<br />an envelope.</> : <>You&apos;ve got<br />an envelope.</>}
        </h1>

        <div className="relative mt-12 text-left" style={{ marginTop: shownOpen ? 48 + w * 0.36 : 48, transition: "margin 900ms cubic-bezier(.2,.8,.2,1) 700ms" }}>
          <Envelope width={w} open={shownOpen} sealed={state?.status !== "opened"}
            onSealClick={sealed && !open ? () => setOpen(true) : undefined} sealHint="Break the seal"
            letter={
              state?.status === "opened" ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <div className="font-serif text-3xl italic">Opened</div>
                  {state.at && <div className="mt-2 font-mono text-[11px] uppercase tracking-[.18em] text-[#8a7a66]">{new Date(state.at * 1000).toLocaleString()}</div>}
                </div>
              ) : sealed ? (
                <Letter amount={amount} asset={sealed.asset} note={data?.note} from={data?.from} tag={done ? "Received" : undefined} />
              ) : null
            } />
          {open && <Flecks />}
        </div>

        <div className="mt-10 w-full max-w-md">
          {!state && !loadError && <p className="animate-pulse text-faint">Reading the envelope from Solana…</p>}
          {loadError && <p className="text-wax-hi">{loadError}</p>}

          {state?.status === "empty" && (
            <div className="rounded-2xl border border-line bg-night-2 p-6 text-muted">
              <div className="flex items-center justify-center gap-2 text-ink"><span className="size-2 animate-pulse rounded-full bg-brass" />Not sealed yet</div>
              <p className="mt-2 text-sm">There&apos;s nothing in this envelope yet. If it was just sent, the sender may still be sealing it; this page updates on its own.</p>
            </div>
          )}

          {sealed && !open && <p className="animate-pulse text-muted">Tap the wax seal to open it</p>}

          {sealed && open && !done && (
            <div className="rise rounded-2xl border border-line bg-night-2 p-6 text-left" style={{ animationDelay: "1.6s" }}>
              <div className="text-lg">Where should it go?</div>
              <div className="mt-4 flex gap-1 rounded-lg bg-night p-1 text-sm">
                {(["wallet", "paste"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMode(m)} className={`flex-1 rounded-md py-2 ${mode === m ? "bg-night-3 text-ink" : "text-faint hover:text-ink"}`}>
                    {m === "wallet" ? "Connect a wallet" : "Paste an address"}
                  </button>
                ))}
              </div>
              {mode === "wallet" ? (
                <div className="mt-4">{connected ? <WalletButton /> : <WalletButton label="Connect wallet" className="w-full" />}</div>
              ) : (
                <input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Your Solana wallet address" className="input mt-4 font-mono text-sm" spellCheck={false} />
              )}
              {mode === "paste" && pasted && !recipient && <p className="mt-2 text-sm text-wax-hi">That isn&apos;t a Solana wallet address.</p>}
              <button type="button" disabled={!recipient || busy} onClick={claim}
                className="mt-5 w-full rounded-full bg-wax px-6 py-3.5 font-medium text-ink hover:bg-wax-hi disabled:cursor-not-allowed disabled:opacity-40">
                {busy ? "Moving it to your wallet…" : `Move ${amount} ${sealed.asset} to my wallet`}
              </button>
              {error && <p className="mt-3 text-sm text-wax-hi">{error}</p>}
              <p className="mt-4 text-xs text-faint">You don&apos;t need any SOL: the envelope pays the network fee. No wallet yet? <a href="https://phantom.com/download" target="_blank" rel="noreferrer noopener" className="text-brass hover:underline">Get Phantom</a>, then come back to this link.</p>
            </div>
          )}

          {done && (
            <div className="rise rounded-2xl border border-good/30 bg-good/5 p-6">
              <div className="text-lg">Sent to your wallet</div>
              <p className="mt-1 font-mono text-xs text-muted">{done.to.slice(0, 6)}…{done.to.slice(-6)}</p>
              <a href={explorerTx(done.signature)} target="_blank" rel="noreferrer noopener" className="mt-4 inline-block text-sm text-brass hover:underline">See the transaction ↗</a>
              {sealed && <div className="mt-5"><ShareCardButton label="Share card" spec={{ kind: "caught", amount, asset: sealed.asset, from: data?.from }} /></div>}
              <div className="mt-6 border-t border-line pt-5 text-sm text-muted">Want to send one back? <Link href="/send" className="text-ink hover:underline">Seal an envelope →</Link></div>
            </div>
          )}

          {state?.status === "opened" && !done && (
            <div className="rounded-2xl border border-line bg-night-2 p-6 text-muted">
              <p>Someone has already opened this envelope and moved the money out.</p>
              <a href={explorerTx(state.signature)} target="_blank" rel="noreferrer noopener" className="mt-3 inline-block text-sm text-brass hover:underline">See where it went ↗</a>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <div className="glow pointer-events-none absolute inset-x-0 top-0 h-[900px]" />
      <Nav />
      {children}
    </main>
  );
}
