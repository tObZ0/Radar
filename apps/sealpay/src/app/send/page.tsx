"use client";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { Envelope } from "@/components/envelope";
import { Letter } from "@/components/letter";
import { Nav } from "@/components/site";
import { WalletButton } from "@/components/wallet";
import { USDC_MINT, explorerTx } from "@/lib/config";
import {
  type Asset, buildFundTransaction, confirmSignature, decimalsOf, envelopeKeypair, envelopeLink, formatUnits, minOf, newEnvelopeSeed, readEnvelope,
  seedToString, solanaPayUrl, toBaseUnits, USDC_DECIMALS, USDC_SOL_RESERVE, validateAmount,
} from "@/lib/envelope";
import { friendlyError, isEmail } from "@/lib/errors";
import { MAX_SHARES, MIN_SHARES, type Split, buildPacketFundTransactions, packetLink, packetReserveLamports, readPacket, shareKeypairs, splitAmounts, validatePacket } from "@/lib/packet";
import { removeSent, saveSent } from "@/lib/sent-store";

type Step = "write" | "sealing" | "qr" | "sealed";

export default function SendPage() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, signAllTransactions, connected } = useWallet();
  const [kind, setKind] = useState<"single" | "packet">("single");
  const [people, setPeople] = useState(5);
  const [split, setSplit] = useState<Split>("random");
  const [asset, setAsset] = useState<Asset>("USDC");
  const [amount, setAmount] = useState("");
  const [to, setTo] = useState("");
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>("write");
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [fundSig, setFundSig] = useState<string | null>(null);
  const [stamped, setStamped] = useState(false);
  const [qr, setQr] = useState<{ img: string; url: string; address: string } | null>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [w, setW] = useState(460);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const f = () => setW(Math.min(480, window.innerWidth - 48));
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);

  // The connected wallet's real balance of the chosen asset.
  useEffect(() => {
    let off = false;
    setBalance(null);
    if (!publicKey) return;
    (async () => {
      try {
        if (asset === "SOL") {
          const l = await connection.getBalance(publicKey);
          if (!off) setBalance(`${formatUnits(BigInt(l), 9, 4)} SOL`);
        } else {
          const r = await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, publicKey, true)).catch(() => null);
          if (!off) setBalance(`${r ? formatUnits(BigInt(r.value.amount), USDC_DECIMALS, 2) : "0"} USDC`);
        }
      } catch { if (!off) setBalance(null); }
    })();
    return () => { off = true; };
  }, [publicKey, asset, connection, step]);

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  const isPacket = kind === "packet";
  const check = isPacket ? validatePacket(asset, amount || "0", people) : validateAmount(asset, amount || "0");
  const ready = amount !== "" && check.ok;

  const finish = useCallback((sig: string | null) => {
    setFundSig(sig);
    setStep("sealed");
    setStamped(false);
    setTimeout(() => setStamped(true), 1000); // flip first, then press the seal
  }, []);

  function prepare() {
    const seed = newEnvelopeSeed();
    const kp = envelopeKeypair(seed);
    const l = envelopeLink(window.location.origin, { seed, to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined });
    // Saved before any money moves, so a closed tab can never strand funds.
    saveSent({ seed: seedToString(seed), address: kp.publicKey.toBase58(), asset, amount, to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined, createdAt: Date.now() });
    setLink(l);
    return { seed, kp, l };
  }

  async function sealWithWallet() {
    if (!check.ok || !publicKey) return;
    setError(null);
    const { seed, kp, l } = prepare();
    setStep("sealing");
    try {
      const tx = buildFundTransaction({ sender: publicKey, envelope: kp.publicKey, asset, units: check.units, usdcMint: USDC_MINT });
      const bh = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = bh.blockhash;
      const sig = await sendTransaction(tx, connection);
      await confirmSignature(connection, sig, bh.lastValidBlockHeight);
      saveSent({ seed: seedToString(seed), address: kp.publicKey.toBase58(), asset, amount, to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined, createdAt: Date.now(), fundSignature: sig });
      void l;
      finish(sig);
    } catch (e) {
      const st = await readEnvelope(connection, kp.publicKey, USDC_MINT).catch(() => null);
      if (st?.status === "sealed") return finish(null); // it landed after all
      removeSent(kp.publicKey.toBase58());
      setError(friendlyError(e, asset));
      setStep("write");
    }
  }

  async function sealPacket() {
    if (!check.ok || !publicKey) return;
    setError(null);
    const master = newEnvelopeSeed();
    const kps = await shareKeypairs(master, people);
    const shares = kps.map((k) => k.publicKey);
    const l = packetLink(window.location.origin, { master, n: people, from: from.trim() || undefined, note: note.trim() || undefined });
    const entry = { kind: "packet" as const, shares: people, split, seed: seedToString(master), address: shares[0].toBase58(), asset, amount, from: from.trim() || undefined, note: note.trim() || undefined, createdAt: Date.now() };
    saveSent(entry); // before any money moves, so a closed tab can never strand funds
    setLink(l);
    setStep("sealing");
    try {
      const amounts = splitAmounts(check.units, people, split, toBaseUnits(String(minOf(asset)), decimalsOf(asset))!);
      const txs = buildPacketFundTransactions({ sender: publicKey, shares, amounts, asset, usdcMint: USDC_MINT });
      const bh = await connection.getLatestBlockhash("confirmed");
      txs.forEach((tx) => { tx.recentBlockhash = bh.blockhash; });
      let sigs: string[] = [];
      if (txs.length > 1 && signAllTransactions) {
        const signed = await signAllTransactions(txs);
        for (const tx of signed) sigs.push(await connection.sendRawTransaction(tx.serialize(), { maxRetries: 5 }));
      } else {
        for (const tx of txs) sigs.push(await sendTransaction(tx, connection));
      }
      await Promise.all(sigs.map((sig) => confirmSignature(connection, sig, bh.lastValidBlockHeight)));
      saveSent({ ...entry, fundSignature: sigs[0] });
      finish(sigs[0]);
    } catch (e) {
      const st = await readPacket(connection, shares, USDC_MINT).catch(() => null);
      if (st && st.sealed > 0) return finish(null); // (some of) it landed after all; Sent shows what's inside
      removeSent(shares[0].toBase58());
      setError(friendlyError(e, asset));
      setStep("write");
    }
  }

  async function sealWithQr() {
    if (!check.ok || asset !== "SOL") return;
    setError(null);
    const { kp } = prepare();
    const url = solanaPayUrl(kp.publicKey, check.units);
    const img = await QRCode.toDataURL(url, { margin: 1, width: 560, color: { dark: "#2a211b", light: "#f8f2e6" } });
    setQr({ img, url, address: kp.publicKey.toBase58() });
    setStep("qr");
    pollRef.current = setInterval(async () => {
      const st = await readEnvelope(connection, kp.publicKey, USDC_MINT).catch(() => null);
      if (st?.status === "sealed") { if (pollRef.current) clearInterval(pollRef.current); finish(null); }
    }, 2500);
  }

  function cancelQr() {
    if (pollRef.current) clearInterval(pollRef.current);
    if (qr) removeSent(qr.address);
    setQr(null); setStep("write");
  }

  function reset() {
    setStep("write"); setAmount(""); setTo(""); setNote(""); setLink(""); setFundSig(null); setStamped(false); setQr(null); setCopied(false);
  }

  const shareText = isPacket
    ? `${from.trim() || "Someone"} dropped a red packet: ${amount} ${asset} for the first ${people} people to open it. Tap the seal, quick:`
    : `${from.trim() || "Someone"} sealed ${amount} ${asset} in an envelope for you. Tap the wax seal to open it:`;
  const mailto = `mailto:${isEmail(to) ? encodeURIComponent(to.trim()) : ""}?subject=${encodeURIComponent(`${from.trim() || "Someone"} sent you a sealed envelope`)}&body=${encodeURIComponent(`${shareText}\n\n${link}\n\nKeep this link to yourself: whoever has it can open the envelope.`)}`;

  return (
    <main className="relative min-h-dvh">
      <div className="glow pointer-events-none absolute inset-x-0 top-0 h-[800px]" />
      <Nav />
      <div className="relative mx-auto grid max-w-6xl gap-12 px-6 pb-24 pt-6 lg:grid-cols-[1fr_1fr] lg:pt-12">
        <div className="order-2 lg:order-1">
          {step !== "sealed" ? (
            <div className="rise">
              <div className="eyebrow">{isPacket ? "New red packet" : "New envelope"}</div>
              <h1 className="mt-3 font-serif text-5xl">{isPacket ? "Drop it in the group." : "Write your letter."}</h1>
              <div className="mt-6 flex gap-1 rounded-xl border border-line bg-night-2 p-1 text-sm" role="tablist">
                {([["single", "One person"], ["packet", "A group · red packet"]] as const).map(([k, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={kind === k} disabled={step !== "write"} onClick={() => setKind(k)}
                    className={`flex-1 rounded-lg py-2.5 ${kind === k ? (k === "packet" ? "bg-wax text-ink" : "bg-night-3 text-ink") : "text-faint hover:text-ink"}`}>{label}</button>
                ))}
              </div>
              <div className="mt-6 space-y-5">
                {isPacket ? (
                  <div>
                    <div className="mb-2 flex items-center justify-between text-sm"><span>How many people?</span><span className="text-xs text-faint">The first {people} to open it each get a share</span></div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center rounded-xl border border-line bg-night-2">
                        <button type="button" aria-label="Fewer people" disabled={step !== "write" || people <= MIN_SHARES} onClick={() => setPeople((n) => Math.max(MIN_SHARES, n - 1))} className="px-4 py-3 text-xl text-muted hover:text-ink disabled:opacity-30">−</button>
                        <span className="w-10 text-center font-serif text-3xl tabular-nums">{people}</span>
                        <button type="button" aria-label="More people" disabled={step !== "write" || people >= MAX_SHARES} onClick={() => setPeople((n) => Math.min(MAX_SHARES, n + 1))} className="px-4 py-3 text-xl text-muted hover:text-ink disabled:opacity-30">+</button>
                      </div>
                      <div className="flex flex-1 gap-1 rounded-xl border border-line bg-night-2 p-1 text-sm">
                        {([["random", "Lucky draw"], ["equal", "Equal"]] as const).map(([k, label]) => (
                          <button key={k} type="button" disabled={step !== "write"} onClick={() => setSplit(k)} className={`flex-1 rounded-lg py-2.5 ${split === k ? "bg-night-3 text-ink" : "text-faint hover:text-ink"}`}>{label}</button>
                        ))}
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-faint">{split === "random" ? "Everyone gets a random amount. Someone gets lucky." : "Everyone gets the same amount."}</p>
                  </div>
                ) : (
                  <Field label="Who's it for?" hint="An email, or just a name. It's written on the envelope.">
                    <input value={to} onChange={(e) => setTo(e.target.value)} maxLength={120} placeholder="ada@example.com" className="input" disabled={step !== "write"} />
                  </Field>
                )}
                <div>
                  <div className="mb-2 flex items-center justify-between text-sm"><span>{isPacket ? "Total in the packet" : "Amount"}</span>{balance && <span className="font-mono text-xs text-faint">You have {balance}</span>}</div>
                  <div className="flex overflow-hidden rounded-xl border border-line bg-night-2 focus-within:border-brass/60">
                    <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(",", "."))} placeholder="25" className="min-w-0 flex-1 bg-transparent px-4 py-3.5 font-serif text-3xl outline-none" disabled={step !== "write"} aria-label="Amount" />
                    <div className="flex items-center gap-1 p-1.5">
                      {(["USDC", "SOL"] as Asset[]).map((a) => (
                        <button key={a} type="button" onClick={() => setAsset(a)} disabled={step !== "write"}
                          className={`rounded-lg px-3 py-2 text-sm ${asset === a ? "bg-wax text-ink" : "text-muted hover:text-ink"}`}>{a}</button>
                      ))}
                    </div>
                  </div>
                  {amount !== "" && !check.ok && <p className="mt-2 text-sm text-wax-hi">{check.error}</p>}
                  {isPacket ? (
                    <p className="mt-2 text-xs text-faint">Plus {formatUnits(BigInt(packetReserveLamports(asset, people)), 9)} SOL in network deposits ({people} × {formatUnits(BigInt(packetReserveLamports(asset, 1)), 9)}) so nobody needs SOL to open their share. What&apos;s left goes to them.</p>
                  ) : asset === "USDC" && <p className="mt-2 text-xs text-faint">Includes a {formatUnits(BigInt(USDC_SOL_RESERVE), 9)} SOL network deposit so they can open it without any SOL. What&apos;s left goes to them.</p>}
                </div>
                <Field label="A note" hint={`${note.length}/140`}>
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} rows={2} placeholder={isPacket ? "Happy new year, fam." : "Dinner's on me."} className="input resize-none" disabled={step !== "write"} />
                </Field>
                <Field label="From" hint="Optional. How they'll know it's you.">
                  <input value={from} onChange={(e) => setFrom(e.target.value)} maxLength={60} placeholder="Your name" className="input" disabled={step !== "write"} />
                </Field>
              </div>

              {step === "qr" && qr ? (
                <div className="rise mt-8 rounded-2xl border border-line bg-night-2 p-6">
                  <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                    <img src={qr.img} alt="Solana Pay QR code" className="size-44 rounded-lg" />
                    <div>
                      <div className="text-lg">Scan with your Solana wallet</div>
                      <p className="mt-2 text-sm text-muted">It sends {amount} SOL (plus a tiny fee reserve) into the envelope. This page seals it the moment it lands.</p>
                      <a href={qr.url} className="mt-4 inline-block text-sm text-brass hover:underline">Open in wallet app →</a>
                      <div className="mt-4 flex items-center gap-2 text-sm text-faint"><span className="size-2 animate-pulse rounded-full bg-brass" />Waiting for payment…</div>
                      <button type="button" onClick={cancelQr} className="mt-4 text-sm text-faint hover:text-ink">Cancel</button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  {connected ? (
                    <button type="button" disabled={!ready || step !== "write"} onClick={isPacket ? sealPacket : sealWithWallet}
                      className="rounded-full bg-wax px-7 py-3.5 font-medium text-ink hover:bg-wax-hi disabled:cursor-not-allowed disabled:opacity-40">
                      {step === "sealing" ? "Approve in your wallet…" : isPacket ? `Seal the red packet${ready ? ` · ${amount} ${asset}` : ""}` : `Seal ${ready ? `${amount} ${asset}` : "it"}`}
                    </button>
                  ) : (
                    <WalletButton label="Connect wallet to seal" className="!bg-wax !text-ink !px-7 !py-3.5 hover:!bg-wax-hi" />
                  )}
                  {connected && <WalletButton />}
                  {asset === "SOL" && !isPacket && step === "write" && (
                    <button type="button" disabled={!ready} onClick={sealWithQr} className="px-3 py-3 text-sm text-muted hover:text-ink disabled:opacity-40">or pay with a QR code</button>
                  )}
                </div>
              )}
              {error && <p className="mt-4 text-sm text-wax-hi">{error}</p>}
            </div>
          ) : (
            <div className="rise">
              <div className="eyebrow text-good">Sealed</div>
              <h1 className="mt-3 font-serif text-5xl">{isPacket ? "Your red packet is ready." : "Your envelope is ready."}</h1>
              <p className="mt-4 max-w-md text-muted">{isPacket
                ? `Drop this link in a group chat. The first ${people} people to open it each get ${split === "random" ? "a random share" : "an equal share"}, straight to their wallet.`
                : `Send this link to ${to.trim() || "them"}. When they open it, the ${asset} moves straight to their wallet.`}</p>
              <div className="mt-8 flex items-center gap-2 rounded-xl border border-line bg-night-2 p-2 pl-4">
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">{link}</span>
                <button type="button" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); }}
                  className="rounded-lg bg-ink px-4 py-2 text-sm text-night">{copied ? "Copied" : "Copy"}</button>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <a href={mailto} className="rounded-full border border-line-strong px-5 py-2.5 text-sm hover:border-brass/60">Send by email</a>
                <a href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${link}`)}`} target="_blank" rel="noreferrer noopener" className="rounded-full border border-line-strong px-5 py-2.5 text-sm hover:border-brass/60">WhatsApp</a>
                <a href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer noopener" className="rounded-full border border-line-strong px-5 py-2.5 text-sm hover:border-brass/60">Telegram</a>
                {isPacket && <a href={`https://x.com/intent/post?text=${encodeURIComponent(`${shareText}\n\n${link}`)}`} target="_blank" rel="noreferrer noopener" className="rounded-full border border-line-strong px-5 py-2.5 text-sm hover:border-brass/60">Post on X</a>}
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <button type="button" onClick={() => navigator.share({ title: "A sealed envelope for you", text: shareText, url: link }).catch(() => {})} className="rounded-full border border-line-strong px-5 py-2.5 text-sm hover:border-brass/60">More…</button>
                )}
              </div>
              <div className="mt-8 rounded-xl border border-wax/40 bg-wax/10 p-4 text-sm text-muted">
                {isPacket ? (
                  <><span className="text-ink">Anyone with this link can grab a share.</span> One per wallet, first come first served. Whatever nobody claims you can take back from <Link href="/sent" className="text-brass hover:underline">Sent</Link> on this device.</>
                ) : (
                  <><span className="text-ink">Whoever has this link can open the envelope.</span> Send it only to {to.trim() || "the right person"}. Until it&apos;s opened you can take it back from <Link href="/sent" className="text-brass hover:underline">Sent</Link> on this device.</>
                )}
              </div>
              <div className="mt-8 flex gap-6 text-sm">
                {fundSig && <a href={explorerTx(fundSig)} target="_blank" rel="noreferrer noopener" className="text-faint hover:text-ink">View on explorer ↗</a>}
                <button type="button" onClick={reset} className="text-faint hover:text-ink">Seal another</button>
              </div>
            </div>
          )}
        </div>

        <div className="order-1 flex justify-center pt-4 lg:order-2 lg:sticky lg:top-10 lg:self-start lg:pt-16">
          <div className="relative">
            <Envelope width={w} side={step === "sealed" ? "back" : "front"} sealed={step === "sealed" ? stamped : false} tone={isPacket ? "red" : "paper"}
              to={isPacket ? `The first ${people} to open it` : to.trim()} from={from.trim()} stamp={asset}
              letter={<Letter amount={amount || "0"} asset={asset} note={note.trim()} from={from.trim()} tag={isPacket ? `Split ${people} ways` : undefined} />} />
            {stamped && <span className="stamp-ripple pointer-events-none absolute left-1/2 top-[60%] -ml-16 -mt-16 size-32 rounded-full border-2 border-wax-hi" />}
          </div>
        </div>
      </div>
    </main>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="mb-2 flex items-center justify-between text-sm"><span>{label}</span>{hint && <span className="text-xs text-faint">{hint}</span>}</div>
      {children}
    </label>
  );
}
