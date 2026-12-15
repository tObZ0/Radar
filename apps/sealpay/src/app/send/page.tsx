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
import { BASE_CHAIN_ID, BASE_RPC_URL, BASE_USDC, BTC_API, BTC_NET, USDC_MINT, baseExplorerTx, btcExplorerAddress, explorerTx } from "@/lib/config";
import { bip21, btcAddress, esploraApi, isBtcAddress, readBtcEnvelope, validateBtcAmount } from "@/lib/bitcoin";
import { type EvmAsset, evmAccount, evmChain, evmClient, formatEvm, fundCalls, gasReserve, readEvmEnvelope, validateEvmAmount } from "@/lib/evm";
import { type InjectedWallet, connect as connectEvm, discoverWallets, ensureChain, friendlyEvmError, sendTx } from "@/lib/evm-wallet";
import { type Address, erc20Abi } from "viem";
import {
  type Asset, buildFundTransaction, confirmSignature, decimalsOf, envelopeKeypair, envelopeLink, formatUnits, minOf, newEnvelopeSeed, readEnvelope,
  seedToString, solanaPayUrl, toBaseUnits, USDC_DECIMALS, USDC_SOL_RESERVE, validateAmount,
} from "@/lib/envelope";
import { friendlyError, isEmail } from "@/lib/errors";
import { MAX_SHARES, MIN_SHARES, type Split, buildPacketFundTransactions, packetLink, packetReserveLamports, readPacket, shareKeypairs, splitAmounts, validatePacket } from "@/lib/packet";
import { removeSent, saveSent } from "@/lib/sent-store";
import { ShareCardButton } from "@/components/share-card";
import { lockUntil, roundForTime, timeForRound, timedLink } from "@/lib/timelock";

const MIN_DELAY = 2 * 60_000, MAX_DELAY = 366 * 86_400_000;
/** "YYYY-MM-DDTHH:mm" in local time, for <input type="datetime-local">. */
const localInput = (ms: number) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000); return d.toISOString().slice(0, 16); };

type Step = "write" | "sealing" | "qr" | "sealed";
type Net = "solana" | "base" | "bitcoin";

let baseClientCache: ReturnType<typeof evmClient> | null = null;
const baseClient = () => (baseClientCache ??= evmClient(evmChain(BASE_CHAIN_ID, BASE_RPC_URL)));

export default function SendPage() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, signAllTransactions, connected } = useWallet();
  const [kind, setKind] = useState<"single" | "packet">("single");
  const [people, setPeople] = useState(5);
  const [split, setSplit] = useState<Split>("random");
  const [timing, setTiming] = useState<"now" | "later">("now");
  const [openAt, setOpenAt] = useState("");
  const [opensAt, setOpensAt] = useState<number | null>(null);
  const [net, setNet] = useState<Net>("solana");
  const [solAsset, setAsset] = useState<Asset>("USDC");
  const [evmAsset, setEvmAsset] = useState<EvmAsset>("USDC");
  const [evmWallets, setEvmWallets] = useState<InjectedWallet[]>([]);
  const [evmWallet, setEvmWallet] = useState<InjectedWallet | null>(null);
  const [evmFrom, setEvmFrom] = useState<Address | null>(null);
  const isBase = net === "base";
  const isBtc = net === "bitcoin";
  const asset: string = isBtc ? "BTC" : isBase ? evmAsset : solAsset;
  const [btcReturn, setBtcReturn] = useState("");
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
    if (isBtc) return;
    if (isBase) {
      if (!evmFrom) return;
      (async () => {
        try {
          const c = baseClient();
          const units = evmAsset === "ETH" ? await c.getBalance({ address: evmFrom })
            : await c.readContract({ address: BASE_USDC, abi: erc20Abi, functionName: "balanceOf", args: [evmFrom] });
          if (!off) setBalance(`${formatEvm(units, evmAsset, evmAsset === "ETH" ? 5 : 2)} ${evmAsset}`);
        } catch { if (!off) setBalance(null); }
      })();
      return () => { off = true; };
    }
    if (!publicKey) return;
    (async () => {
      try {
        if (solAsset === "SOL") {
          const l = await connection.getBalance(publicKey);
          if (!off) setBalance(`${formatUnits(BigInt(l), 9, 4)} SOL`);
        } else {
          // getParsedAccountInfo, not getTokenAccountBalance: some free RPCs (PublicNode) refuse the latter.
          const r = await connection.getParsedAccountInfo(getAssociatedTokenAddressSync(USDC_MINT, publicKey, true));
          const raw = (r.value?.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } } | undefined)?.parsed?.info?.tokenAmount?.amount ?? "0";
          if (!off) setBalance(`${formatUnits(BigInt(raw), USDC_DECIMALS, 2)} USDC`);
        }
      } catch { if (!off) setBalance(null); }
    })();
    return () => { off = true; };
  }, [publicKey, solAsset, connection, step, isBase, isBtc, evmFrom, evmAsset]);

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);
  useEffect(() => discoverWallets(setEvmWallets), []);

  async function pickEvmWallet(wl: InjectedWallet) {
    setError(null);
    try {
      const addr = await connectEvm(wl);
      await ensureChain(wl, BASE_CHAIN_ID, BASE_RPC_URL);
      setEvmWallet(wl); setEvmFrom(addr);
    } catch (e) { setError(friendlyEvmError(e)); }
  }

  function pickNet(n: Net) {
    setNet(n);
    if (n !== "solana") setKind("single"); // group envelopes are Solana-only for now
  }

  const isPacket = kind === "packet";
  const check = isBtc ? validateBtcAmount(amount || "0") : isBase ? validateEvmAmount(evmAsset, amount || "0") : isPacket ? validatePacket(solAsset, amount || "0", people) : validateAmount(solAsset, amount || "0");
  const openAtMs = timing === "later" && openAt ? new Date(openAt).getTime() : null;
  const timingError = timing === "later"
    ? !openAtMs ? "Pick a date and time" : openAtMs < Date.now() + MIN_DELAY ? "Pick a time at least a few minutes from now" : openAtMs > Date.now() + MAX_DELAY ? "Up to a year from now" : null
    : null;
  const ready = amount !== "" && check.ok && !timingError && (!isBtc || isBtcAddress(btcReturn, BTC_NET));

  /** For a timed envelope: lock the key until the chosen moment and build the timed link. */
  async function timed(secret: string, extra: { n?: number; chain?: "base" | "bitcoin"; asset?: string }) {
    if (timing !== "later" || !openAtMs) return null;
    const round = roundForTime(openAtMs);
    const sealed = await lockUntil(secret, round);
    const at = timeForRound(round);
    setOpensAt(at);
    return { link: timedLink(window.location.origin, { sealed, n: extra.n, chain: extra.chain, asset: extra.asset, to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined }), opensAt: at };
  }

  const finish = useCallback((sig: string | null) => {
    setFundSig(sig);
    setStep("sealed");
    setStamped(false);
    setTimeout(() => setStamped(true), 1000); // flip first, then press the seal
  }, []);

  async function prepare() {
    const seed = newEnvelopeSeed();
    const kp = envelopeKeypair(seed);
    const t = await timed(`k:${seedToString(seed)}`, {});
    const l = t?.link ?? envelopeLink(window.location.origin, { seed, to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined });
    const entry = { seed: seedToString(seed), address: kp.publicKey.toBase58(), asset: solAsset, amount, to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined, createdAt: Date.now(), ...(t ?? {}) };
    // Saved before any money moves, so a closed tab can never strand funds.
    saveSent(entry);
    setLink(l);
    return { seed, kp, l, entry };
  }

  async function sealWithWallet() {
    if (!check.ok || !publicKey) return;
    setError(null);
    // Check SOL first: wallets often refuse a short transaction with only "Unexpected error".
    if (solAsset === "USDC") {
      const [have, rent] = await Promise.all([
        connection.getBalance(publicKey, "confirmed").catch(() => null),
        connection.getMinimumBalanceForRentExemption(165).catch(() => 2_039_280),
      ]);
      const need = USDC_SOL_RESERVE + rent + 20_000;
      if (have !== null && have < need) {
        setError(`You need about ${formatUnits(BigInt(need), 9, 4)} SOL in this wallet to seal USDC (you have ${formatUnits(BigInt(have), 9, 4)}). It covers the network fee and lets them open it without any SOL. Add a little SOL and try again.`);
        return;
      }
    }
    const { kp, entry } = await prepare();
    setStep("sealing");
    try {
      const tx = buildFundTransaction({ sender: publicKey, envelope: kp.publicKey, asset: solAsset, units: check.units, usdcMint: USDC_MINT });
      const bh = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = bh.blockhash;
      const sig = await sendTransaction(tx, connection);
      await confirmSignature(connection, sig, bh.lastValidBlockHeight);
      saveSent({ ...entry, fundSignature: sig });
      finish(sig);
    } catch (e) {
      const st = await readEnvelope(connection, kp.publicKey, USDC_MINT).catch(() => null);
      if (st?.status === "sealed") return finish(null); // it landed after all
      removeSent(kp.publicKey.toBase58());
      setError(friendlyError(e, solAsset));
      setStep("write");
    }
  }

  async function sealPacket() {
    if (!check.ok || !publicKey) return;
    setError(null);
    const master = newEnvelopeSeed();
    const kps = await shareKeypairs(master, people);
    const shares = kps.map((k) => k.publicKey);
    const t = await timed(`p:${seedToString(master)}`, { n: people });
    const l = t?.link ?? packetLink(window.location.origin, { master, n: people, from: from.trim() || undefined, note: note.trim() || undefined });
    const entry = { kind: "packet" as const, shares: people, split, seed: seedToString(master), address: shares[0].toBase58(), asset: solAsset, amount, from: from.trim() || undefined, note: note.trim() || undefined, createdAt: Date.now(), ...(t ?? {}) };
    saveSent(entry); // before any money moves, so a closed tab can never strand funds
    setLink(l);
    setStep("sealing");
    try {
      const amounts = splitAmounts(check.units, people, split, toBaseUnits(String(minOf(solAsset)), decimalsOf(solAsset))!);
      const txs = buildPacketFundTransactions({ sender: publicKey, shares, amounts, asset: solAsset, usdcMint: USDC_MINT });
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
      setError(friendlyError(e, solAsset));
      setStep("write");
    }
  }

  async function sealWithQr() {
    if (!check.ok || solAsset !== "SOL") return;
    setError(null);
    const { kp } = await prepare();
    const url = solanaPayUrl(kp.publicKey, check.units);
    const img = await QRCode.toDataURL(url, { margin: 1, width: 560, color: { dark: "#2a211b", light: "#f8f2e6" } });
    setQr({ img, url, address: kp.publicKey.toBase58() });
    setStep("qr");
    pollRef.current = setInterval(async () => {
      const st = await readEnvelope(connection, kp.publicKey, USDC_MINT).catch(() => null);
      if (st?.status === "sealed") { if (pollRef.current) clearInterval(pollRef.current); finish(null); }
    }, 2500);
  }

  async function sealBase() {
    if (!check.ok || !evmWallet || !evmFrom) return;
    setError(null);
    setStep("sealing");
    const seed = newEnvelopeSeed();
    const env = evmAccount(seed).address;
    const client = baseClient();
    let saved = false;
    try {
      await ensureChain(evmWallet, BASE_CHAIN_ID, BASE_RPC_URL);
      const reserve = await gasReserve(client, evmAsset, BASE_USDC);
      const t = await timed(`k:${seedToString(seed)}`, { chain: "base", asset: evmAsset });
      const l = t?.link ?? envelopeLink(window.location.origin, { seed, chain: "base", asset: evmAsset, to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined });
      const entry = { chain: "base" as const, seed: seedToString(seed), address: env, asset: evmAsset, amount, returnTo: evmFrom, to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined, createdAt: Date.now(), ...(t ?? {}) };
      saveSent(entry); // before any money moves, so a closed tab can never strand funds
      saved = true;
      setLink(l);
      let last: string | null = null;
      for (const call of fundCalls(env, evmAsset, check.units, reserve, BASE_USDC)) {
        const hash = await sendTx(evmWallet, evmFrom, call);
        const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
        if (receipt.status !== "success") throw new Error("The network rejected the transaction.");
        last = hash;
      }
      saveSent({ ...entry, fundSignature: last ?? undefined });
      finish(last);
    } catch (e) {
      if (saved) {
        const st = await readEvmEnvelope(client, env, BASE_USDC, evmAsset).catch(() => null);
        if (st?.status === "sealed") return finish(null); // it landed after all
        const wei = await client.getBalance({ address: env }).catch(() => 1n);
        if (wei === 0n) removeSent(env); // keep it if a gas reserve is inside, so it can be taken back
      }
      setError(friendlyEvmError(e));
      setStep("write");
    }
  }

  async function sealBtc() {
    if (!check.ok || !isBtcAddress(btcReturn, BTC_NET)) return;
    setError(null);
    const seed = newEnvelopeSeed();
    const addr = btcAddress(seed, BTC_NET);
    const t = await timed(`k:${seedToString(seed)}`, { chain: "bitcoin", asset: "BTC" });
    const l = t?.link ?? envelopeLink(window.location.origin, { seed, chain: "bitcoin", asset: "BTC", to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined });
    saveSent({ chain: "bitcoin", seed: seedToString(seed), address: addr, asset: "BTC", amount, returnTo: btcReturn.trim(), to: to.trim() || undefined, from: from.trim() || undefined, note: note.trim() || undefined, createdAt: Date.now(), ...(t ?? {}) });
    setLink(l);
    const url = bip21(addr, check.units);
    const img = await QRCode.toDataURL(url, { margin: 1, width: 560, color: { dark: "#2a211b", light: "#f8f2e6" } });
    setQr({ img, url, address: addr });
    setStep("qr");
    const api = esploraApi(BTC_API);
    pollRef.current = setInterval(async () => {
      const st = await readBtcEnvelope(api, addr).catch(() => null);
      if (st && st.status !== "empty") { if (pollRef.current) clearInterval(pollRef.current); finish(addr); }
    }, 5000);
  }

  async function cancelQr() {
    if (pollRef.current) clearInterval(pollRef.current);
    if (qr) {
      // Only forget it if nothing has arrived: a payment in flight must stay takeable-back.
      const st = isBtc ? await readBtcEnvelope(esploraApi(BTC_API), qr.address).catch(() => null) : null;
      if (!isBtc || st?.status === "empty") removeSent(qr.address);
    }
    setQr(null); setStep("write");
  }

  function reset() {
    setStep("write"); setError(null); setAmount(""); setTo(""); setNote(""); setLink(""); setOpensAt(null); setFundSig(null); setStamped(false); setQr(null); setCopied(false);
  }

  const shareText = isPacket
    ? `${from.trim() || "Someone"} sealed ${amount} ${asset} in an envelope for the group. The first ${people} to open it each get a share. Tap the seal, quick:`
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
              <div className="eyebrow">{isPacket ? "New group envelope" : "New envelope"}</div>
              <h1 className="mt-3 font-serif text-5xl">{isPacket ? "Drop it in the group." : "Write your letter."}</h1>
              <div className="mt-6 flex items-center gap-2 text-sm">
                <span className="text-faint">Network</span>
                {([["solana", "Solana"], ["base", "Base"], ["bitcoin", "Bitcoin"]] as const).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={net === k} disabled={step !== "write"} onClick={() => pickNet(k)}
                    className={`rounded-full border px-3.5 py-1.5 ${net === k ? "border-brass/60 text-ink" : "border-line text-faint hover:text-ink"}`}>{label}</button>
                ))}
              </div>
              <div className="mt-4 flex gap-1 rounded-xl border border-line bg-night-2 p-1 text-sm" role="tablist">
                {([["single", "One person"], ["packet", "A group"]] as const).map(([k, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={kind === k} disabled={step !== "write" || (k === "packet" && net !== "solana")} title={k === "packet" && net !== "solana" ? "Group envelopes are on Solana for now" : undefined} onClick={() => setKind(k)}
                    className={`flex-1 rounded-lg py-2.5 ${kind === k ? "bg-night-3 text-ink" : "text-faint hover:text-ink"}`}>{label}</button>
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
                  <div className="mb-2 flex items-center justify-between text-sm"><span>{isPacket ? "Total for the group" : "Amount"}</span>{balance && <span className="font-mono text-xs text-faint">You have {balance}</span>}</div>
                  <div className="flex overflow-hidden rounded-xl border border-line bg-night-2 focus-within:border-brass/60">
                    <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(",", "."))} placeholder="25" className="min-w-0 flex-1 bg-transparent px-4 py-3.5 font-serif text-3xl outline-none" disabled={step !== "write"} aria-label="Amount" />
                    <div className="flex items-center gap-1 p-1.5">
                      {(isBtc ? ["BTC"] : isBase ? ["USDC", "ETH"] : ["USDC", "SOL"]).map((a) => (
                        <button key={a} type="button" onClick={() => isBtc ? undefined : (isBase ? setEvmAsset(a as EvmAsset) : setAsset(a as Asset))} disabled={step !== "write"}
                          className={`rounded-lg px-3 py-2 text-sm ${asset === a ? "bg-wax text-ink" : "text-muted hover:text-ink"}`}>{a}</button>
                      ))}
                    </div>
                  </div>
                  {amount !== "" && !check.ok && <p className="mt-2 text-sm text-wax-hi">{check.error}</p>}
                  {isBtc ? (
                    <p className="mt-2 text-xs text-faint">The Bitcoin network fee for opening (usually well under a dollar) comes out of this amount, so they need nothing to open it.</p>
                  ) : isBase ? (
                    <p className="mt-2 text-xs text-faint">Plus a few cents of ETH for gas, so they can open it on Base without any ETH. What&apos;s left goes to them.</p>
                  ) : isPacket ? (
                    <p className="mt-2 text-xs text-faint">Plus {formatUnits(BigInt(packetReserveLamports(solAsset, people)), 9)} SOL in network deposits ({people} × {formatUnits(BigInt(packetReserveLamports(solAsset, 1)), 9)}) so nobody needs SOL to open their share. What&apos;s left goes to them.</p>
                  ) : asset === "USDC" && <p className="mt-2 text-xs text-faint">Includes a {formatUnits(BigInt(USDC_SOL_RESERVE), 9)} SOL network deposit so they can open it without any SOL. What&apos;s left goes to them.</p>}
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between text-sm"><span>When can they open it?</span>{timing === "later" && <span className="text-xs text-faint">Locked until then. Nobody can open it early.</span>}</div>
                  <div className="flex gap-1 rounded-xl border border-line bg-night-2 p-1 text-sm">
                    {([["now", "Right away"], ["later", "At a time I pick"]] as const).map(([k, label]) => (
                      <button key={k} type="button" disabled={step !== "write"} onClick={() => { setTiming(k); if (k === "later" && !openAt) setOpenAt(localInput(Date.now() + 86_400_000)); }}
                        className={`flex-1 rounded-lg py-2.5 ${timing === k ? "bg-night-3 text-ink" : "text-faint hover:text-ink"}`}>{label}</button>
                    ))}
                  </div>
                  {timing === "later" && (
                    <>
                      <input type="datetime-local" value={openAt} onChange={(e) => setOpenAt(e.target.value)} min={localInput(Date.now() + MIN_DELAY)} max={localInput(Date.now() + MAX_DELAY)}
                        className="input mt-3 font-mono text-sm [color-scheme:dark]" disabled={step !== "write"} aria-label="Opens at" />
                      {timingError ? <p className="mt-2 text-sm text-wax-hi">{timingError}</p>
                        : <p className="mt-2 text-xs text-faint">Their link shows a countdown and unlocks on its own at that moment. You can still take it back before then.</p>}
                    </>
                  )}
                </div>
                {isBtc && (
                  <Field label="Your Bitcoin address" hint="Where take-backs go if it's never opened">
                    <input value={btcReturn} onChange={(e) => setBtcReturn(e.target.value)} placeholder={BTC_NET === "mainnet" ? "bc1…" : "tb1…"} spellCheck={false} className="input font-mono text-sm" disabled={step !== "write"} />
                    {btcReturn && !isBtcAddress(btcReturn, BTC_NET) && <p className="mt-2 text-sm text-wax-hi">That isn&apos;t a Bitcoin address.</p>}
                  </Field>
                )}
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
                    <img src={qr.img} alt={isBtc ? "Bitcoin payment QR code" : "Solana Pay QR code"} className="size-44 rounded-lg" />
                    <div className="min-w-0">
                      <div className="text-lg">Scan with your {isBtc ? "Bitcoin" : "Solana"} wallet</div>
                      <p className="mt-2 text-sm text-muted">{isBtc
                        ? `Send exactly ${amount} BTC to this envelope from any Bitcoin wallet. This page seals it the moment the payment shows up.`
                        : `It sends ${amount} SOL (plus a tiny fee reserve) into the envelope. This page seals it the moment it lands.`}</p>
                      {isBtc && (
                        <button type="button" onClick={() => navigator.clipboard.writeText(qr.address)} title="Copy address"
                          className="mt-3 block max-w-full truncate rounded-lg border border-line px-3 py-2 text-left font-mono text-xs text-muted hover:text-ink">{qr.address}</button>
                      )}
                      <a href={qr.url} className="mt-4 inline-block text-sm text-brass hover:underline">Open in wallet app →</a>
                      <div className="mt-4 flex items-center gap-2 text-sm text-faint"><span className="size-2 animate-pulse rounded-full bg-brass" />Waiting for payment…</div>
                      <button type="button" onClick={cancelQr} className="mt-4 text-sm text-faint hover:text-ink">Cancel</button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  {isBtc ? (
                    <button type="button" disabled={!ready || step !== "write"} onClick={sealBtc}
                      className="rounded-full bg-wax px-7 py-3.5 font-medium text-ink hover:bg-wax-hi disabled:cursor-not-allowed disabled:opacity-40">
                      {`Seal ${ready ? `${amount} BTC` : "it"}: get the payment QR`}
                    </button>
                  ) : isBase ? (
                    evmFrom ? (
                      <>
                        <button type="button" disabled={!ready || step !== "write"} onClick={sealBase}
                          className="rounded-full bg-wax px-7 py-3.5 font-medium text-ink hover:bg-wax-hi disabled:cursor-not-allowed disabled:opacity-40">
                          {step === "sealing" ? "Approve in your wallet…" : `Seal ${ready ? `${amount} ${asset}` : "it"} on Base`}
                        </button>
                        <span className="font-mono text-xs text-faint">{evmWallet?.name} · {evmFrom.slice(0, 6)}…{evmFrom.slice(-4)}</span>
                      </>
                    ) : evmWallets.length ? (
                      evmWallets.map((wl) => (
                        <button key={wl.rdns ?? wl.name} type="button" onClick={() => pickEvmWallet(wl)}
                          className="flex items-center gap-2 rounded-full bg-wax px-6 py-3.5 font-medium text-ink hover:bg-wax-hi">
                          {wl.icon && <img src={wl.icon} alt="" className="size-5 rounded" />}Connect {wl.name}
                        </button>
                      ))
                    ) : (
                      <p className="text-sm text-muted">No Ethereum wallet found in this browser. Install MetaMask, Coinbase Wallet or Rabby, or open this page in your wallet&apos;s browser.</p>
                    )
                  ) : connected ? (
                    <button type="button" disabled={!ready || step !== "write"} onClick={isPacket ? sealPacket : sealWithWallet}
                      className="rounded-full bg-wax px-7 py-3.5 font-medium text-ink hover:bg-wax-hi disabled:cursor-not-allowed disabled:opacity-40">
                      {step === "sealing" ? "Approve in your wallet…" : isPacket ? `Seal it for the group${ready ? ` · ${amount} ${asset}` : ""}` : `Seal ${ready ? `${amount} ${asset}` : "it"}`}
                    </button>
                  ) : (
                    <WalletButton label="Connect wallet to seal" className="!bg-wax !text-ink !px-7 !py-3.5 hover:!bg-wax-hi" />
                  )}
                  {connected && net === "solana" && <WalletButton />}
                  {net === "solana" && asset === "SOL" && !isPacket && step === "write" && (
                    <button type="button" disabled={!ready} onClick={sealWithQr} className="px-3 py-3 text-sm text-muted hover:text-ink disabled:opacity-40">or pay with a QR code</button>
                  )}
                </div>
              )}
              {error && <p className="mt-4 text-sm text-wax-hi">{error}</p>}
            </div>
          ) : (
            <div className="rise">
              <div className="eyebrow text-good">Sealed</div>
              <h1 className="mt-3 font-serif text-5xl">{isPacket ? "Your group envelope is ready." : "Your envelope is ready."}</h1>
              <p className="mt-4 max-w-md text-muted">{isPacket
                ? `Drop this link in a group chat. The first ${people} people to open it each get ${split === "random" ? "a random share" : "an equal share"}, straight to their wallet.`
                : `Send this link to ${to.trim() || "them"}. When they open it, the ${asset} moves straight to their wallet.`}</p>
              {isBtc && (
                <p className="mt-3 max-w-md text-sm text-brass">Your payment is in. Bitcoin confirms it in about 10 minutes; the link works now and unlocks the moment it does.</p>
              )}
              {opensAt && (
                <p className="mt-3 max-w-md text-sm text-brass">Locked until {new Date(opensAt).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. Until then the link shows a countdown.</p>
              )}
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
                <ShareCardButton label="Share card" link={isPacket ? link : undefined}
                  spec={{ kind: "sealed", amount, asset, from: from.trim() || undefined, to: isPacket ? undefined : to.trim() || undefined, group: isPacket ? people : undefined, opensAt: opensAt ?? undefined }} />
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
                {fundSig && <a href={isBtc ? btcExplorerAddress(fundSig) : isBase ? baseExplorerTx(fundSig) : explorerTx(fundSig)} target="_blank" rel="noreferrer noopener" className="text-faint hover:text-ink">View on explorer ↗</a>}
                <button type="button" onClick={reset} className="text-faint hover:text-ink">Seal another</button>
              </div>
            </div>
          )}
        </div>

        <div className="order-1 flex justify-center pt-4 lg:order-2 lg:sticky lg:top-10 lg:self-start lg:pt-16">
          <div className="relative">
            <Envelope width={w} side={step === "sealed" ? "back" : "front"} sealed={step === "sealed" ? stamped : false}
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
