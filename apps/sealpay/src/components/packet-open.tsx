"use client";
/**
 * Opening a group envelope: tap the wax seal, grab a random share, watch the rest go.
 * Everything shown (shares left, who got what) is read from the chain.
 */
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { type Keypair, PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Envelope } from "@/components/envelope";
import { Flecks } from "@/components/flecks";
import { Letter } from "@/components/letter";
import { WalletButton } from "@/components/wallet";
import { ShareCardButton } from "@/components/share-card";
import { USDC_MINT, explorerTx } from "@/lib/config";
import { type Asset, decimalsOf, formatUnits } from "@/lib/envelope";
import { friendlyError } from "@/lib/errors";
import { type PacketLink, type PacketState, claimShare, readPacket, shareKeypairs } from "@/lib/packet";

type Mine = { signature: string; units: string; asset: Asset; to: string };
const CLAIMED_KEY = "sealpay.claimed.v1";
const loadMine = (id: string): Mine | null => {
  try { return JSON.parse(localStorage.getItem(CLAIMED_KEY) || "{}")[id] ?? null; } catch { return null; }
};
const saveMine = (id: string, m: Mine) => {
  try { const all = JSON.parse(localStorage.getItem(CLAIMED_KEY) || "{}"); all[id] = m; localStorage.setItem(CLAIMED_KEY, JSON.stringify(all)); } catch { /* private mode */ }
};

const fmt = (units: bigint, asset: Asset) => formatUnits(units, decimalsOf(asset), asset === "SOL" ? 4 : 2);
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function PacketOpen({ link }: { link: PacketLink }) {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();
  const [kps, setKps] = useState<Keypair[] | null>(null);
  const [st, setSt] = useState<PacketState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"wallet" | "paste">("wallet");
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [justGot, setJustGot] = useState(false);
  const [w, setW] = useState(520);
  const stRef = useRef<PacketState | null>(null);

  useEffect(() => {
    const f = () => setW(Math.min(540, window.innerWidth - 40));
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);
  useEffect(() => { shareKeypairs(link.master, link.n).then(setKps); }, [link]);
  const id = kps?.[0].publicKey.toBase58() ?? "";
  useEffect(() => { if (id) setMine(loadMine(id)); }, [id]);

  // Live: keep reading the packet while there's anything left, so you watch it drain.
  useEffect(() => {
    if (!kps) return;
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    const pubs = kps.map((k) => k.publicKey);
    const load = async () => {
      try {
        const next = await readPacket(connection, pubs, USDC_MINT, stRef.current);
        if (off) return;
        stRef.current = next; setSt(next); setLoadError(null);
        if (next.sealed > 0 || next.opened === 0) timer = setTimeout(load, next.opened === 0 && next.sealed === 0 ? 4000 : 7000);
      } catch (e) {
        if (off) return;
        setLoadError(friendlyError(e)); timer = setTimeout(load, 6000);
      }
    };
    load();
    return () => { off = true; clearTimeout(timer); };
  }, [kps, connection]);

  const recipient = useMemo(() => {
    if (mode === "wallet") return publicKey ?? null;
    try { const k = new PublicKey(pasted.trim()); return PublicKey.isOnCurve(k.toBytes()) ? k : null; } catch { return null; }
  }, [mode, publicKey, pasted]);

  async function grab() {
    if (!kps || !st || !recipient) return;
    setBusy(true); setError(null);
    try {
      const res = await claimShare(connection, kps, st, recipient, USDC_MINT);
      const m: Mine = { signature: res.signature, units: res.units.toString(), asset: res.asset, to: recipient.toBase58() };
      saveMine(id, m); setMine(m); setJustGot(true);
      const next = await readPacket(connection, kps.map((k) => k.publicKey), USDC_MINT, stRef.current).catch(() => null);
      if (next) { stRef.current = next; setSt(next); }
    } catch (e) {
      setError(friendlyError(e));
      const next = await readPacket(connection, kps.map((k) => k.publicKey), USDC_MINT, stRef.current).catch(() => null);
      if (next) { stRef.current = next; setSt(next); }
    } finally { setBusy(false); }
  }

  const asset: Asset = st?.asset ?? mine?.asset ?? "USDC";
  const allGone = !!st && st.sealed === 0 && st.opened > 0;
  const notYet = !!st && st.sealed === 0 && st.opened === 0;
  const opened = (st?.shares ?? []).filter((s) => s.status === "opened").sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const best = opened.reduce<bigint>((m, s) => (s.units !== undefined && s.units > m ? s.units : m), 0n);
  const myUnits = mine ? BigInt(mine.units) : null;
  const luckiest = myUnits !== null && opened.length > 1 && myUnits >= best;
  const shownOpen = open || !!mine || allGone;

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-24 pt-4 text-center">
      <div className="eyebrow text-brass">For the group · {link.n} shares</div>
      <h1 className="rise mt-3 font-serif text-[clamp(40px,7vw,72px)] leading-none">
        {mine ? (justGot ? "You caught one." : "You got yours.") : allGone ? "All gone." : link.from ? <>{link.from} sent<br />the group an envelope.</> : <>An envelope<br />for the group.</>}
      </h1>

      {st && !notYet && (
        <div className="rise mt-6 flex flex-col items-center gap-3">
          <div className="flex flex-wrap justify-center gap-1.5" aria-hidden>
            {st.shares.map((s) => (
              <span key={s.index} className={`size-3 rounded-full border transition-colors duration-500 ${s.status === "sealed" ? "border-brass bg-brass" : "border-line-strong bg-transparent"}`} />
            ))}
          </div>
          <div className="font-mono text-xs uppercase tracking-[.18em] text-muted">
            {st.sealed > 0 ? <>{st.sealed} of {link.n} left · {fmt(st.remaining, asset)} {asset} inside</> : <>All {link.n} shares taken</>}
          </div>
        </div>
      )}

      <div className="relative text-left" style={{ marginTop: shownOpen ? 48 + w * 0.36 : 48, transition: "margin 900ms cubic-bezier(.2,.8,.2,1) 700ms" }}>
        <Envelope width={w} open={shownOpen} sealed={!allGone || !!mine}
          onSealClick={st && st.sealed > 0 && !open && !mine ? () => setOpen(true) : undefined} sealHint="Break the seal"
          letter={
            mine && myUnits !== null ? (
              <Letter amount={fmt(myUnits, mine.asset)} asset={mine.asset} note={link.note} from={link.from} tag="Your share">
                {luckiest && <span className="rounded-full bg-wax px-2.5 py-1 font-mono text-[10px] uppercase tracking-[.16em] text-paper">Luckiest so far</span>}
              </Letter>
            ) : allGone ? (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <div className="font-serif text-3xl italic">All gone</div>
                <div className="mt-2 font-mono text-[11px] uppercase tracking-[.18em] text-[#8a7a66]">Every share was taken</div>
              </div>
            ) : (
              <Letter amount="?" asset={asset} note={link.note} from={link.from} tag="Lucky draw" />
            )
          } />
        {mine && justGot && <Flecks />}
      </div>

      <div className="mt-10 w-full max-w-md">
        {!st && !loadError && <p className="animate-pulse text-faint">Reading the packet from Solana…</p>}
        {loadError && <p className="text-wax-hi">{loadError}</p>}

        {notYet && (
          <div className="rounded-2xl border border-line bg-night-2 p-6 text-muted">
            <div className="flex items-center justify-center gap-2 text-ink"><span className="size-2 animate-pulse rounded-full bg-brass" />Not sealed yet</div>
            <p className="mt-2 text-sm">Nothing inside yet. If it was just dropped, the sender may still be sealing it; this page updates on its own.</p>
          </div>
        )}

        {st && st.sealed > 0 && !open && !mine && <p className="animate-pulse text-muted">Tap the wax seal to grab your share</p>}

        {st && st.sealed > 0 && open && !mine && (
          <div className="rise rounded-2xl border border-line bg-night-2 p-6 text-left" style={{ animationDelay: "1.6s" }}>
            <div className="text-lg">Where should your share go?</div>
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
            <button type="button" disabled={!recipient || busy} onClick={grab}
              className="mt-5 w-full rounded-full bg-wax px-6 py-3.5 font-medium text-ink hover:bg-wax-hi disabled:cursor-not-allowed disabled:opacity-40">
              {busy ? "Grabbing your share…" : "Grab my share"}
            </button>
            {error && <p className="mt-3 text-sm text-wax-hi">{error}</p>}
            <p className="mt-4 text-xs text-faint">One share per wallet. You don&apos;t need any SOL: each share pays its own network fee. No wallet yet? <a href="https://phantom.com/download" target="_blank" rel="noreferrer noopener" className="text-brass hover:underline">Get Phantom</a>, then come back to this link.</p>
          </div>
        )}

        {mine && (
          <div className="rise rounded-2xl border border-good/30 bg-good/5 p-6">
            <div className="text-lg">{fmt(BigInt(mine.units), mine.asset)} {mine.asset} sent to your wallet</div>
            <p className="mt-1 font-mono text-xs text-muted">{short(mine.to)}</p>
            <a href={explorerTx(mine.signature)} target="_blank" rel="noreferrer noopener" className="mt-4 inline-block text-sm text-brass hover:underline">See the transaction ↗</a>
            <div className="mt-5"><ShareCardButton label="Brag about it" spec={{ kind: "caught", amount: fmt(BigInt(mine.units), mine.asset), asset: mine.asset, from: link.from, luckiest, group: link.n }} /></div>
            <div className="mt-6 border-t border-line pt-5 text-sm text-muted">Your turn. <Link href="/send" className="text-ink hover:underline">Send one to your group →</Link></div>
          </div>
        )}

        {allGone && !mine && (
          <div className="rounded-2xl border border-line bg-night-2 p-6 text-muted">
            <p>Too slow this time: every share has been grabbed.</p>
            <Link href="/send" className="mt-3 inline-block text-sm text-brass hover:underline">Send one to your own group →</Link>
          </div>
        )}

        {opened.length > 0 && (
          <div className="mt-8 text-left">
            <div className="eyebrow mb-3">Who got what</div>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
              {opened.map((s) => {
                const you = !!mine && s.recipient === mine.to;
                const top = opened.length > 1 && s.units !== undefined && s.units === best;
                return (
                  <li key={s.index} className={`flex items-center gap-3 px-4 py-3 text-sm ${you ? "bg-wax/10" : "bg-night-2"}`}>
                    <span className="font-mono text-xs text-muted">{s.recipient ? short(s.recipient) : "someone"}</span>
                    {you && <span className="rounded-full border border-wax/50 px-2 py-0.5 text-[10px] uppercase tracking-[.14em] text-wax-hi">you</span>}
                    {top && <span title="Luckiest" className="text-brass">♛</span>}
                    <span className="ml-auto font-serif text-lg">{s.units !== undefined ? fmt(s.units, asset) : "—"} <span className="italic text-wax-hi">{asset}</span></span>
                    {s.signature && <a href={explorerTx(s.signature)} target="_blank" rel="noreferrer noopener" className="text-faint hover:text-ink" aria-label="Transaction">↗</a>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
