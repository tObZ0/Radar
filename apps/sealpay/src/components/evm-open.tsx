"use client";
/** Opening an envelope on Base: tap the seal, choose where it goes, the envelope pays the gas. */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { type Address, isAddress } from "viem";
import { Envelope } from "@/components/envelope";
import { Flecks } from "@/components/flecks";
import { Letter } from "@/components/letter";
import { ShareCardButton } from "@/components/share-card";
import { BASE_CHAIN_ID, BASE_RPC_URL, BASE_USDC, baseExplorerTx } from "@/lib/config";
import type { LinkData } from "@/lib/envelope";
import { type EvmAsset, type EvmState, evmAccount, evmChain, evmClient, formatEvm, openEvmEnvelope, readEvmEnvelope } from "@/lib/evm";
import { type InjectedWallet, connect, discoverWallets, friendlyEvmError } from "@/lib/evm-wallet";

export function EvmOpen({ data }: { data: LinkData }) {
  const client = useMemo(() => evmClient(evmChain(BASE_CHAIN_ID, BASE_RPC_URL)), []);
  const env = useMemo(() => evmAccount(data.seed).address, [data]);
  const hint = data.asset === "ETH" || data.asset === "USDC" ? (data.asset as EvmAsset) : undefined;
  const [state, setState] = useState<EvmState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [wallets, setWallets] = useState<InjectedWallet[]>([]);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ hash: string; to: string } | null>(null);
  const [w, setW] = useState(520);

  useEffect(() => {
    const f = () => setW(Math.min(540, window.innerWidth - 40));
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);
  useEffect(() => discoverWallets(setWallets), []);
  useEffect(() => {
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const st = await readEvmEnvelope(client, env, BASE_USDC, hint);
        if (off) return;
        setState(st); setLoadError(null);
        if (st.status === "empty") timer = setTimeout(load, 4000);
      } catch (e) {
        if (off) return;
        setLoadError(friendlyEvmError(e)); timer = setTimeout(load, 5000);
      }
    };
    load();
    return () => { off = true; clearTimeout(timer); };
  }, [client, env, hint]);

  async function claim() {
    if (!isAddress(to.trim())) return;
    setBusy(true); setError(null);
    try {
      const res = await openEvmEnvelope(client, data.seed, to.trim() as Address, BASE_USDC);
      setDone({ hash: res.hash, to: to.trim() });
    } catch (e) {
      setError(friendlyEvmError(e));
      readEvmEnvelope(client, env, BASE_USDC, hint).then(setState).catch(() => {});
    } finally { setBusy(false); }
  }

  const sealed = state?.status === "sealed" ? state : null;
  const shownOpen = open || state?.status === "opened";
  const amount = sealed ? formatEvm(sealed.units, sealed.asset) : "";

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-24 pt-4 text-center">
      <div className="eyebrow">{data.to ? `For ${data.to}` : "A sealed envelope"} · on Base</div>
      <h1 className="rise mt-3 font-serif text-[clamp(40px,7vw,72px)] leading-none">
        {done ? "It's yours." : state?.status === "opened" ? "Already opened." : data.from ? <>{data.from} sent you<br />an envelope.</> : <>You&apos;ve got<br />an envelope.</>}
      </h1>

      <div className="relative text-left" style={{ marginTop: shownOpen ? 48 + w * 0.36 : 48, transition: "margin 900ms cubic-bezier(.2,.8,.2,1) 700ms" }}>
        <Envelope width={w} open={shownOpen} sealed={state?.status !== "opened"}
          onSealClick={sealed && !open ? () => setOpen(true) : undefined} sealHint="Break the seal"
          letter={state?.status === "opened" ? (
            <div className="flex h-full items-center justify-center font-serif text-3xl italic">Opened</div>
          ) : sealed ? (
            <Letter amount={amount} asset={sealed.asset} note={data.note} from={data.from} tag={done ? "Received" : "On Base"} />
          ) : null} />
        {open && <Flecks />}
      </div>

      <div className="mt-10 w-full max-w-md">
        {!state && !loadError && <p className="animate-pulse text-faint">Reading the envelope from Base…</p>}
        {loadError && <p className="text-wax-hi">{loadError}</p>}
        {state?.status === "empty" && (
          <div className="rounded-2xl border border-line bg-night-2 p-6 text-muted">
            <div className="flex items-center justify-center gap-2 text-ink"><span className="size-2 animate-pulse rounded-full bg-brass" />Not sealed yet</div>
            <p className="mt-2 text-sm">Nothing inside yet. If it was just sent, the sender may still be sealing it; this page updates on its own.</p>
          </div>
        )}
        {sealed && !open && <p className="animate-pulse text-muted">Tap the wax seal to open it</p>}

        {sealed && open && !done && (
          <div className="rise rounded-2xl border border-line bg-night-2 p-6 text-left" style={{ animationDelay: "1.6s" }}>
            <div className="text-lg">Where should it go?</div>
            <p className="mt-1 text-sm text-muted">Any Ethereum address you control on Base: MetaMask, Coinbase, Rabby, Phantom…</p>
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x… your wallet address" className="input mt-4 font-mono text-sm" spellCheck={false} />
            {wallets.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {wallets.map((wl) => (
                  <button key={wl.rdns ?? wl.name} type="button" onClick={() => connect(wl).then(setTo).catch((e) => setError(friendlyEvmError(e)))}
                    className="flex items-center gap-2 rounded-full border border-line-strong px-3 py-1.5 text-xs text-muted hover:border-brass/60 hover:text-ink">
                    {wl.icon && <img src={wl.icon} alt="" className="size-4" />}Use {wl.name}
                  </button>
                ))}
              </div>
            )}
            {to && !isAddress(to.trim()) && <p className="mt-2 text-sm text-wax-hi">That isn&apos;t an Ethereum address.</p>}
            <button type="button" disabled={!isAddress(to.trim()) || busy} onClick={claim}
              className="mt-5 w-full rounded-full bg-wax px-6 py-3.5 font-medium text-ink hover:bg-wax-hi disabled:cursor-not-allowed disabled:opacity-40">
              {busy ? "Moving it to your wallet…" : `Move ${amount} ${sealed.asset} to my wallet`}
            </button>
            {error && <p className="mt-3 text-sm text-wax-hi">{error}</p>}
            <p className="mt-4 text-xs text-faint">You don&apos;t need any ETH: the envelope pays the gas from its own reserve, and what&apos;s left of it comes to you too.</p>
          </div>
        )}

        {done && sealed && (
          <div className="rise rounded-2xl border border-good/30 bg-good/5 p-6">
            <div className="text-lg">Sent to your wallet on Base</div>
            <p className="mt-1 font-mono text-xs text-muted">{done.to.slice(0, 6)}…{done.to.slice(-4)}</p>
            <a href={baseExplorerTx(done.hash)} target="_blank" rel="noreferrer noopener" className="mt-4 inline-block text-sm text-brass hover:underline">See the transaction ↗</a>
            <div className="mt-5"><ShareCardButton label="Share card" spec={{ kind: "caught", amount, asset: sealed.asset, from: data.from }} /></div>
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
