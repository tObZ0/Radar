"use client";
/** Opening an envelope on Bitcoin: tap the seal, paste an address, the fee comes out of the amount. */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Envelope } from "@/components/envelope";
import { Flecks } from "@/components/flecks";
import { Letter } from "@/components/letter";
import { ShareCardButton } from "@/components/share-card";
import { BTC_API, BTC_NET, btcExplorerTx } from "@/lib/config";
import type { LinkData } from "@/lib/envelope";
import { type BtcState, btcAddress, esploraApi, formatBtc, isBtcAddress, openBtcEnvelope, readBtcEnvelope } from "@/lib/bitcoin";

export function friendlyBtcError(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/fetch|network|Bitcoin API 5|timeout/i.test(m)) return "Couldn't reach the Bitcoin network. Check your connection and try again.";
  return m.length > 160 ? m.slice(0, 160) + "…" : m;
}

export function BtcOpen({ data }: { data: LinkData }) {
  const api = useMemo(() => esploraApi(BTC_API), []);
  const env = useMemo(() => btcAddress(data.seed, BTC_NET), [data]);
  const [state, setState] = useState<BtcState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ txid: string; to: string; sats: bigint } | null>(null);
  const [w, setW] = useState(520);

  useEffect(() => {
    const f = () => setW(Math.min(540, window.innerWidth - 40));
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);
  useEffect(() => {
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const st = await readBtcEnvelope(api, env);
        if (off) return;
        setState(st); setLoadError(null);
        if (st.status === "empty" || st.status === "pending") timer = setTimeout(load, 15_000);
      } catch (e) {
        if (off) return;
        setLoadError(friendlyBtcError(e)); timer = setTimeout(load, 10_000);
      }
    };
    load();
    return () => { off = true; clearTimeout(timer); };
  }, [api, env]);

  async function claim() {
    if (!isBtcAddress(to, BTC_NET)) return;
    setBusy(true); setError(null);
    try {
      const res = await openBtcEnvelope(api, data.seed, BTC_NET, to.trim());
      setDone({ txid: res.txid, to: to.trim(), sats: res.sats });
    } catch (e) {
      setError(friendlyBtcError(e));
      readBtcEnvelope(api, env).then(setState).catch(() => {});
    } finally { setBusy(false); }
  }

  const sealed = state?.status === "sealed" ? state : null;
  const pending = state?.status === "pending" ? state : null;
  const shownOpen = open || state?.status === "opened";
  const amount = sealed ? formatBtc(sealed.sats) : pending ? formatBtc(pending.sats) : "";
  const got = done ? formatBtc(done.sats) : "";

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-24 pt-4 text-center">
      <div className="eyebrow">{data.to ? `For ${data.to}` : "A sealed envelope"} · on Bitcoin</div>
      <h1 className="rise mt-3 font-serif text-[clamp(40px,7vw,72px)] leading-none">
        {done ? "It's yours." : state?.status === "opened" ? "Already opened." : data.from ? <>{data.from} sent you<br />an envelope.</> : <>You&apos;ve got<br />an envelope.</>}
      </h1>

      <div className="relative text-left" style={{ marginTop: shownOpen ? 48 + w * 0.36 : 48, transition: "margin 900ms cubic-bezier(.2,.8,.2,1) 700ms" }}>
        <Envelope width={w} open={shownOpen} sealed={state?.status !== "opened"}
          onSealClick={sealed && !open ? () => setOpen(true) : undefined} sealHint="Break the seal"
          letter={state?.status === "opened" ? (
            <div className="flex h-full items-center justify-center font-serif text-3xl italic">Opened</div>
          ) : sealed ? (
            <Letter amount={done ? got : amount} asset="BTC" note={data.note} from={data.from} tag={done ? "Received" : "On Bitcoin"} />
          ) : null} />
        {open && <Flecks />}
      </div>

      <div className="mt-10 w-full max-w-md">
        {!state && !loadError && <p className="animate-pulse text-faint">Reading the envelope from Bitcoin…</p>}
        {loadError && <p className="text-wax-hi">{loadError}</p>}
        {state?.status === "empty" && (
          <div className="rounded-2xl border border-line bg-night-2 p-6 text-muted">
            <div className="flex items-center justify-center gap-2 text-ink"><span className="size-2 animate-pulse rounded-full bg-brass" />Not sealed yet</div>
            <p className="mt-2 text-sm">Nothing inside yet. If it was just sent, the sender may still be paying it; this page updates on its own.</p>
          </div>
        )}
        {pending && (
          <div className="rounded-2xl border border-line bg-night-2 p-6 text-muted">
            <div className="flex items-center justify-center gap-2 text-ink"><span className="size-2 animate-pulse rounded-full bg-brass" />{amount} BTC on its way</div>
            <p className="mt-2 text-sm">Bitcoin is confirming the payment into this envelope, usually about 10 minutes. It unlocks as soon as it&apos;s confirmed; this page updates on its own.</p>
          </div>
        )}
        {sealed && !open && <p className="animate-pulse text-muted">Tap the wax seal to open it</p>}

        {sealed && open && !done && (
          <div className="rise rounded-2xl border border-line bg-night-2 p-6 text-left" style={{ animationDelay: "1.6s" }}>
            <div className="text-lg">Where should it go?</div>
            <p className="mt-1 text-sm text-muted">Any Bitcoin address you control: from your wallet&apos;s Receive screen.</p>
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder={BTC_NET === "mainnet" ? "bc1… your Bitcoin address" : "tb1… your test address"} className="input mt-4 font-mono text-sm" spellCheck={false} />
            {to && !isBtcAddress(to, BTC_NET) && <p className="mt-2 text-sm text-wax-hi">That isn&apos;t a Bitcoin address{BTC_NET !== "mainnet" ? " on this test network" : ""}.</p>}
            <button type="button" disabled={!isBtcAddress(to, BTC_NET) || busy} onClick={claim}
              className="mt-5 w-full rounded-full bg-wax px-6 py-3.5 font-medium text-ink hover:bg-wax-hi disabled:cursor-not-allowed disabled:opacity-40">
              {busy ? "Sending it to your wallet…" : `Move ${amount} BTC to my wallet`}
            </button>
            {error && <p className="mt-3 text-sm text-wax-hi">{error}</p>}
            <p className="mt-4 text-xs text-faint">The Bitcoin network fee (usually well under a dollar) comes out of the envelope, so you don&apos;t need anything to open it.</p>
          </div>
        )}

        {done && (
          <div className="rise rounded-2xl border border-good/30 bg-good/5 p-6">
            <div className="text-lg">{got} BTC is on its way to your wallet</div>
            <p className="mt-1 font-mono text-xs text-muted">{done.to.slice(0, 8)}…{done.to.slice(-6)}</p>
            <p className="mt-2 text-sm text-muted">It shows up in your wallet now and confirms in about 10 minutes.</p>
            <a href={btcExplorerTx(done.txid)} target="_blank" rel="noreferrer noopener" className="mt-4 inline-block text-sm text-brass hover:underline">See the transaction ↗</a>
            <div className="mt-5"><ShareCardButton label="Share card" spec={{ kind: "caught", amount: got, asset: "BTC", from: data.from }} /></div>
            <div className="mt-6 border-t border-line pt-5 text-sm text-muted">Want to send one back? <Link href="/send" className="text-ink hover:underline">Seal an envelope →</Link></div>
          </div>
        )}
        {state?.status === "opened" && !done && (
          <div className="rounded-2xl border border-line bg-night-2 p-6 text-muted">Someone has already opened this envelope and moved the money out.</div>
        )}
      </div>
    </div>
  );
}
