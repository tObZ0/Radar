"use client";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Nav } from "@/components/site";
import { WaxSeal } from "@/components/seal";
import { WalletButton } from "@/components/wallet";
import { BASE_CHAIN_ID, BASE_RPC_URL, BASE_USDC, BTC_API, BTC_NET, USDC_MINT, baseExplorerTx, btcExplorerTx, explorerTx } from "@/lib/config";
import { type BtcState, esploraApi, formatBtc, openBtcEnvelope, readBtcEnvelope } from "@/lib/bitcoin";
import { friendlyBtcError } from "@/components/btc-open";
import { type EvmAsset, type EvmState, evmAccount, evmChain, evmClient, formatEvm, openEvmEnvelope, readEvmEnvelope } from "@/lib/evm";
import { friendlyEvmError } from "@/lib/evm-wallet";
import { type Asset, type EnvelopeState, decimalsOf, envelopeKeypair, envelopeLink, formatUnits, openEnvelope, readEnvelope, seedFromString } from "@/lib/envelope";
import { friendlyError } from "@/lib/errors";
import { type PacketState, packetLink, readPacket, shareKeypairs, takeBackPacket } from "@/lib/packet";
import { type SentEnvelope, listSent, removeSent } from "@/lib/sent-store";
import { ShareCardButton } from "@/components/share-card";

/** A group envelope's state, shaped like an envelope's for the list (plus the counts). */
type Row = EnvelopeState | (PacketState & { status: "packet" }) | { status: "base"; evm: EvmState; hash?: string } | { status: "btc"; btc: BtcState };
const isPacket = (it: SentEnvelope) => it.kind === "packet" && !!it.shares;
const isBase = (it: SentEnvelope) => it.chain === "base";
const isBtc = (it: SentEnvelope) => it.chain === "bitcoin";
let btcApiCache: ReturnType<typeof esploraApi> | null = null;
const btcApi = () => (btcApiCache ??= esploraApi(BTC_API));
let baseClientCache: ReturnType<typeof evmClient> | null = null;
const baseClient = () => (baseClientCache ??= evmClient(evmChain(BASE_CHAIN_ID, BASE_RPC_URL)));
const shortAddr = (a?: string) => a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "your wallet";

export default function SentPage() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [items, setItems] = useState<SentEnvelope[]>([]);
  const [states, setStates] = useState<Record<string, Row | "error">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);

  const refresh = useCallback(async (list: SentEnvelope[]) => {
    for (const it of list) { // one at a time: public RPCs rate-limit bursts
      const st: Row | "error" = isBtc(it)
        ? await readBtcEnvelope(btcApi(), it.address).then((btc) => ({ status: "btc" as const, btc })).catch(() => "error" as const)
        : isBase(it)
        ? await readEvmEnvelope(baseClient(), evmAccount(seedFromString(it.seed)!).address, BASE_USDC, it.asset as EvmAsset)
            .then((evm) => ({ status: "base" as const, evm }))
            .catch(() => "error" as const)
        : isPacket(it)
        ? await shareKeypairs(seedFromString(it.seed)!, it.shares!)
            .then((k) => readPacket(connection, k.map((x) => x.publicKey), USDC_MINT))
            .then((p) => ({ ...p, status: "packet" as const }))
            .catch(() => "error" as const)
        : await readEnvelope(connection, envelopeKeypair(seedFromString(it.seed)!).publicKey, USDC_MINT).catch(() => "error" as const);
      setStates((s) => ({ ...s, [it.address]: st }));
    }
  }, [connection]);

  useEffect(() => { const l = listSent(); setItems(l); refresh(l); }, [refresh]);

  const linkOf = (it: SentEnvelope) => it.link ? it.link : isPacket(it)
    ? packetLink(window.location.origin, { master: seedFromString(it.seed)!, n: it.shares!, from: it.from, note: it.note })
    : envelopeLink(window.location.origin, { seed: seedFromString(it.seed)!, ...(isBase(it) || isBtc(it) ? { chain: it.chain, asset: it.asset } : {}), to: it.to, from: it.from, note: it.note });

  async function takeBack(it: SentEnvelope) {
    if (isBtc(it)) {
      if (!it.returnTo) return;
      setBusy(it.address); setMsg((m) => ({ ...m, [it.address]: "" }));
      try {
        const res = await openBtcEnvelope(btcApi(), seedFromString(it.seed)!, BTC_NET, it.returnTo);
        setMsg((m) => ({ ...m, [it.address]: `Returned ${formatBtc(res.sats)} BTC to ${shortAddr(it.returnTo)} (after a ${formatBtc(res.fee)} BTC network fee).` }));
        setStates((s) => ({ ...s, [it.address]: { status: "btc", btc: { status: "opened", txid: res.txid } } }));
      } catch (e) {
        setMsg((m) => ({ ...m, [it.address]: friendlyBtcError(e) }));
      } finally { setBusy(null); }
      return;
    }
    if (isBase(it)) {
      if (!it.returnTo) return;
      setBusy(it.address); setMsg((m) => ({ ...m, [it.address]: "" }));
      try {
        const res = await openEvmEnvelope(baseClient(), seedFromString(it.seed)!, it.returnTo as `0x${string}`, BASE_USDC);
        setMsg((m) => ({ ...m, [it.address]: `Returned to ${shortAddr(it.returnTo)}.` }));
        setStates((s) => ({ ...s, [it.address]: { status: "base", evm: { status: "opened" }, hash: res.hash } }));
      } catch (e) {
        setMsg((m) => ({ ...m, [it.address]: friendlyEvmError(e) }));
      } finally { setBusy(null); }
      return;
    }
    if (!publicKey) return;
    setBusy(it.address); setMsg((m) => ({ ...m, [it.address]: "" }));
    try {
      const st = states[it.address];
      if (isPacket(it) && st && st !== "error" && st.status === "packet") {
        const kps = await shareKeypairs(seedFromString(it.seed)!, it.shares!);
        const sigs = await takeBackPacket(connection, kps, st, publicKey, USDC_MINT);
        setMsg((m) => ({ ...m, [it.address]: `Took back ${sigs.length} unclaimed share${sigs.length === 1 ? "" : "s"}.` }));
        const next = await readPacket(connection, kps.map((k) => k.publicKey), USDC_MINT).catch(() => null);
        if (next) setStates((s) => ({ ...s, [it.address]: { ...next, status: "packet" } }));
        return;
      }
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
    const holding = st && st !== "error" && (st.status === "sealed" || (st.status === "packet" && st.sealed > 0) || (st.status === "base" && st.evm.status === "sealed") || (st.status === "btc" && (st.btc.status === "sealed" || st.btc.status === "pending")));
    if (holding && !confirm("This envelope still holds money. If you remove it, this device can no longer take it back. Remove anyway?")) return;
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
              const pk = st && st !== "error" && st.status === "packet" ? st : null;
              const sealed = st && st !== "error" && st.status === "sealed" ? st : null;
              const bs = st && st !== "error" && st.status === "base" ? st : null;
              const bsSealed = bs?.evm.status === "sealed" ? bs.evm : null;
              const bt = st && st !== "error" && st.status === "btc" ? st.btc : null;
              const btSats = bt && (bt.status === "sealed" || bt.status === "pending") ? bt.sats : null;
              const live = !!sealed || (!!pk && pk.sealed > 0) || !!bsSealed || bt?.status === "sealed";
              const openedTx = st && st !== "error" && st.status === "opened" ? explorerTx(st.signature) : bs?.hash ? baseExplorerTx(bs.hash) : bt?.status === "opened" && bt.txid ? btcExplorerTx(bt.txid) : null;
              const label = !st ? "Checking…" : st === "error" ? "Couldn't check"
                : bt ? (bt.status === "sealed" ? "Sealed on Bitcoin · waiting to be opened" : bt.status === "pending" ? "Paid · Bitcoin is confirming it" : bt.status === "opened" ? "Opened · Bitcoin" : "Not paid yet · Bitcoin")
                : bs ? (bsSealed ? "Sealed on Base · waiting to be opened" : bs.evm.status === "opened" ? "Opened · Base" : "Not sealed · Base")
                : pk ? (pk.sealed > 0 ? `Group · ${pk.opened} of ${it.shares} grabbed` : pk.opened > 0 ? `Group · all ${it.shares} grabbed` : "Not sealed")
                : sealed ? "Sealed · waiting to be opened" : st.status === "opened" ? "Opened" : "Not sealed";
              return (
                <li key={it.address} className="flex flex-col gap-4 bg-night-2 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-3">
                      <span className="font-serif text-3xl">{sealed ? formatUnits(sealed.units, decimalsOf(sealed.asset), sealed.asset === "SOL" ? 4 : 2) : bsSealed ? formatEvm(bsSealed.units, bsSealed.asset) : btSats !== null ? formatBtc(btSats) : it.amount}</span>
                      <span className="font-serif text-xl italic text-wax-hi">{sealed?.asset ?? bsSealed?.asset ?? it.asset}</span>
                      <span className="truncate text-sm text-muted">{isPacket(it) ? `split ${it.shares} ways${pk && pk.sealed > 0 ? ` · ${formatUnits(pk.remaining, decimalsOf(it.asset as Asset), it.asset === "SOL" ? 4 : 2)} left` : ""}` : `to ${it.to || "—"}`}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-faint">
                      <span className={live ? "text-brass" : ""}>{label}</span>
                      <span>{new Date(it.createdAt).toLocaleString()}</span>
                      {it.opensAt && it.opensAt > Date.now() && live && <span className="text-brass">Locked until {new Date(it.opensAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>}
                      {openedTx && <a href={openedTx} target="_blank" rel="noreferrer noopener" className="hover:text-ink">Opening tx ↗</a>}
                    </div>
                    {msg[it.address] && <p className="mt-2 break-all text-xs text-muted">{msg[it.address]}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {bt?.status === "pending" && (
                      <button type="button" onClick={() => { navigator.clipboard.writeText(linkOf(it)); setCopied(it.address); setTimeout(() => setCopied(null), 1500); }} className="rounded-full border border-line-strong px-4 py-2 hover:border-brass/60">{copied === it.address ? "Copied" : "Copy link"}</button>
                    )}
                    {live && (
                      <>
                        <button type="button" onClick={() => { navigator.clipboard.writeText(linkOf(it)); setCopied(it.address); setTimeout(() => setCopied(null), 1500); }} className="rounded-full border border-line-strong px-4 py-2 hover:border-brass/60">{copied === it.address ? "Copied" : "Copy link"}</button>
                        <button type="button" disabled={(bs || bt ? !it.returnTo : !publicKey) || busy === it.address} onClick={() => takeBack(it)} title={bs || bt ? `Back to ${shortAddr(it.returnTo)}` : publicKey ? "" : "Connect a wallet first"}
                          className="rounded-full border border-line-strong px-4 py-2 hover:border-wax-hi disabled:opacity-40">{busy === it.address ? "Taking back…" : pk ? "Take back the rest" : "Take back"}</button>
                      </>
                    )}
                    {pk && pk.opened > 0 && (() => {
                      const got = pk.shares.filter((x) => x.status === "opened" && x.units !== undefined && x.recipient && x.recipient !== publicKey?.toBase58()); // not what you took back
                      const dec = decimalsOf(it.asset as Asset), md = it.asset === "SOL" ? 4 : 2;
                      const total = got.reduce((a, x) => a + (x.units ?? 0n), 0n);
                      const best = got.reduce((a, x) => (x.units! > a ? x.units! : a), 0n);
                      if (!got.length) return null;
                      return <ShareCardButton label="Recap card" className="rounded-full border border-line-strong px-4 py-2 hover:border-brass/60"
                        spec={{ kind: "recap", total: formatUnits(total, dec, md), asset: it.asset, grabbed: got.length, shares: it.shares!, best: got.length > 1 ? formatUnits(best, dec, md) : undefined, from: it.from }} />;
                    })()}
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
