"use client";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Nav } from "@/components/site";
import { WaxSeal } from "@/components/seal";
import { WalletButton } from "@/components/wallet";
import { USDC_MINT, explorerTx } from "@/lib/config";
import { type EnvelopeState, decimalsOf, envelopeKeypair, envelopeLink, formatUnits, openEnvelope, readEnvelope, seedFromString } from "@/lib/envelope";
import { friendlyError } from "@/lib/errors";
import { type SentEnvelope, listSent, removeSent } from "@/lib/sent-store";

export default function SentPage() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [items, setItems] = useState<SentEnvelope[]>([]);
  const [states, setStates] = useState<Record<string, EnvelopeState | "error">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);

  const refresh = useCallback(async (list: SentEnvelope[]) => {
    for (const it of list) { // one at a time: public RPCs rate-limit bursts
      const st = await readEnvelope(connection, envelopeKeypair(seedFromString(it.seed)!).publicKey, USDC_MINT).catch(() => "error" as const);
      setStates((s) => ({ ...s, [it.address]: st }));
    }
  }, [connection]);

  useEffect(() => { const l = listSent(); setItems(l); refresh(l); }, [refresh]);

  const linkOf = (it: SentEnvelope) => envelopeLink(window.location.origin, { seed: seedFromString(it.seed)!, to: it.to, from: it.from, note: it.note });

  async function takeBack(it: SentEnvelope) {
    if (!publicKey) return;
    setBusy(it.address); setMsg((m) => ({ ...m, [it.address]: "" }));
    try {
      const kp = envelopeKeypair(seedFromString(it.seed)!);
      const res = await openEnvelope(connection, kp, publicKey, USDC_MINT);
      setMsg((m) => ({ ...m, [it.address]: `Returned to your wallet. ${res.signature}` }));
      setStates((s) => ({ ...s, [it.address]: { status: "opened", signature: res.signature, at: Math.floor(Date.now() / 1000) } }));
    } catch (e) {
      setMsg((m) => ({ ...m, [it.address]: friendlyError(e) }));
    } finally { setBusy(null); }
  }

  function forget(it: SentEnvelope) {
    const st = states[it.address];
    if (st && st !== "error" && st.status === "sealed" && !confirm("This envelope still holds money. If you remove it, this device can no longer take it back. Remove anyway?")) return;
    removeSent(it.address); setItems(listSent());
  }

  return (
    <main className="relative min-h-dvh">
      <Nav />
      <div className="mx-auto max-w-4xl px-6 pb-24 pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="eyebrow">Sent from this device</div>
            <h1 className="mt-3 font-serif text-5xl">Your envelopes</h1>
          </div>
          <WalletButton label="Connect to take money back" />
        </div>
        <p className="mt-4 max-w-xl text-sm text-faint">Saved only in this browser. Each one holds the envelope&apos;s key, so anyone using this device could open them.</p>

        {items.length === 0 ? (
          <div className="mt-14 rounded-2xl border border-dashed border-line p-12 text-center">
            <WaxSeal size={54} className="mx-auto" />
            <p className="mt-5 text-muted">No envelopes sent from this browser yet.</p>
            <Link href="/send" className="mt-6 inline-block rounded-full bg-wax px-6 py-3 text-ink hover:bg-wax-hi">Seal your first</Link>
          </div>
        ) : (
          <ul className="mt-10 divide-y divide-line overflow-hidden rounded-2xl border border-line">
            {items.map((it) => {
              const st = states[it.address];
              const sealed = st && st !== "error" && st.status === "sealed" ? st : null;
              const label = !st ? "Checking…" : st === "error" ? "Couldn't check" : sealed ? "Sealed · waiting to be opened" : st.status === "opened" ? "Opened" : "Not sealed";
              return (
                <li key={it.address} className="flex flex-col gap-4 bg-night-2 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-3">
                      <span className="font-serif text-3xl">{sealed ? formatUnits(sealed.units, decimalsOf(sealed.asset), 4) : it.amount}</span>
                      <span className="font-serif text-xl italic text-wax-hi">{sealed?.asset ?? it.asset}</span>
                      <span className="truncate text-sm text-muted">to {it.to || "—"}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-faint">
                      <span className={sealed ? "text-brass" : ""}>{label}</span>
                      <span>{new Date(it.createdAt).toLocaleString()}</span>
                      {st && st !== "error" && st.status === "opened" && <a href={explorerTx(st.signature)} target="_blank" rel="noreferrer noopener" className="hover:text-ink">Opening tx ↗</a>}
                    </div>
                    {msg[it.address] && <p className="mt-2 break-all text-xs text-muted">{msg[it.address]}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {sealed && (
                      <>
                        <button type="button" onClick={() => { navigator.clipboard.writeText(linkOf(it)); setCopied(it.address); setTimeout(() => setCopied(null), 1500); }} className="rounded-full border border-line-strong px-4 py-2 hover:border-brass/60">{copied === it.address ? "Copied" : "Copy link"}</button>
                        <button type="button" disabled={!publicKey || busy === it.address} onClick={() => takeBack(it)} title={publicKey ? "" : "Connect a wallet first"}
                          className="rounded-full border border-line-strong px-4 py-2 hover:border-wax-hi disabled:opacity-40">{busy === it.address ? "Taking back…" : "Take back"}</button>
                      </>
                    )}
                    <button type="button" onClick={() => forget(it)} className="px-2 py-2 text-faint hover:text-ink">Remove</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
