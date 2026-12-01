"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { formatEther, isAddress, parseEther, type Address } from "viem";
import { decodeNote, fetchPoolLeaves, launchDigest, launchTypedData, launchpadAbi, proveLaunch, type Authorization, type LaunchConfig } from "@nocturne/sdk";
import { PageHeader, Card, CardHeader, Button, Field, Input, Notice, Steps, KV, Badge, Segmented, Mono, cx } from "@/components/ui";
import { RequireDeployment, RequireVault } from "@/components/gates";
import { useVault, useWallet } from "@/lib/providers";
import { useProtocolParams } from "@/lib/launches";
import { publicClient } from "@/lib/client";
import { config, txUrl } from "@/lib/config";
import { relayer, type RelayJob } from "@/lib/relayer";
import { identityAccount, newIdentityKey, newPayout } from "@/lib/identity";
import { readiness, useNoteStatus } from "@/lib/notes";
import { compact, duration, hype, short } from "@/lib/format";
import type { StoredNote } from "@/lib/vault";

const STEPS = ["Token", "Bond & liquidity", "Identity & payout", "Review", "Deploy"];

export default function CreatePage() {
  return (
    <>
      <PageHeader eyebrow="Create private launch" title="Configure and deploy" description="Every value below is public after launch. The wallet that funded the note is not." />
      <RequireDeployment>
        <RequireVault purpose="Your notes, launch identity and payout keys live in the vault.">
          <Wizard />
        </RequireVault>
      </RequireDeployment>
    </>
  );
}

function Wizard() {
  const vault = useVault();
  const wallet = useWallet();
  const params = useProtocolParams();
  const [step, setStep] = useState(0);

  // token
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [supply, setSupply] = useState("1000000000");
  const [devPct, setDevPct] = useState(0);
  // bond & liquidity
  const [noteId, setNoteId] = useState<string | null>(null);
  // keep the selected note even after it is marked as spent mid-deployment
  const notes = (vault.data?.notes ?? []).filter((n) => !n.spentInLaunch || n.commitment === noteId);
  const note = notes.find((n) => n.commitment === noteId) ?? null;
  const denom = note ? BigInt(note.denomination) : 0n;
  const [bondPct, setBondPct] = useState(20);
  const [lockDays, setLockDays] = useState(30);
  // identity & payout
  const [payoutMode, setPayoutMode] = useState<"fresh" | "custom">("fresh");
  const [customPayout, setCustomPayout] = useState("");
  const [freshPayout, setFreshPayout] = useState<{ address: Address; privateKey: `0x${string}` } | null>(null);

  const rinfo = useQuery({ queryKey: ["relayer-info"], queryFn: () => relayer.info(vault.data?.prefs.relayerUrl), enabled: !!(config.relayerUrl || vault.data?.prefs.relayerUrl), retry: 1 });
  const quote = useQuery({ queryKey: ["relayer-quote"], queryFn: () => relayer.quote("launch", vault.data?.prefs.relayerUrl), enabled: rinfo.isSuccess, refetchInterval: 30_000 });
  const fee = quote.data ? BigInt(quote.data.fee) : 0n;
  const noteStatus = useNoteStatus(note);
  const ready = readiness(noteStatus.data, vault.data?.prefs.minDepositAgeHours ?? 24);

  useEffect(() => {
    if (!noteId && notes[0]) setNoteId(notes[0].commitment);
  }, [notes, noteId]);
  useEffect(() => {
    if (!freshPayout) setFreshPayout(newPayout());
  }, [freshPayout]);

  const minBondPct = (params.data?.minBondBps ?? 1000) / 100;
  const minLiqPct = (params.data?.minLiquidityBps ?? 2500) / 100;
  const bond = (denom * BigInt(Math.round(bondPct * 100))) / 10_000n;
  const liquidity = denom > bond + fee ? denom - bond - fee : 0n;
  const supplyWei = /^[0-9]{1,18}$/.test(supply) ? parseEther(supply) : 0n;
  const devAlloc = (supplyWei * BigInt(Math.round(devPct * 100))) / 10_000n;
  const poolTokens = supplyWei - devAlloc;
  const payout = (payoutMode === "fresh" ? freshPayout?.address : customPayout) as Address | undefined;
  const identity = identityAccount(vault.data);
  const minDays = params.data ? Number(params.data.minLock) / 86400 : 7;
  const maxDays = params.data ? Number(params.data.maxLock) / 86400 : 365;

  const tokenErr =
    !name.trim() || name.length > 32 ? "Name: 1–32 characters" : !/^[A-Za-z0-9]{1,11}$/.test(symbol) ? "Symbol: 1–11 letters or digits" : supplyWei < parseEther("1") ? "Supply must be at least 1 token" : null;
  const bondErr = !note
    ? "Select a funded note"
    : bondPct < minBondPct
      ? `Bond must be at least ${minBondPct}% of the note`
      : liquidity < (denom * BigInt(minLiqPct * 100)) / 10_000n
        ? `Liquidity must be at least ${minLiqPct}% of the note`
        : lockDays < minDays || lockDays > maxDays
          ? `Lock must be ${minDays}–${maxDays} days`
          : null;
  const payoutErr = !payout || !isAddress(payout) ? "Payout must be a valid address" : null;

  const cfg: LaunchConfig | null = useMemo(
    () =>
      payout && isAddress(payout)
        ? { name: name.trim(), symbol: symbol.toUpperCase(), totalSupply: supplyWei, devAllocationBps: Math.round(devPct * 100), bondAmount: bond, lockDuration: BigInt(lockDays * 86400), payout }
        : null,
    [name, symbol, supplyWei, devPct, bond, lockDays, payout],
  );

  const warnings: string[] = [];
  if (payout && wallet.account && payout.toLowerCase() === wallet.account.toLowerCase()) warnings.push("Payout equals your connected wallet: this links the launch to it when the bond is released.");
  if (!ready.ready) warnings.push(...ready.reasons.map((r) => `Note: ${r}`));
  if (!rinfo.data) warnings.push("Relayer not reachable");
  else if (!rinfo.data.chainIdMatches) warnings.push("Relayer is connected to a different chain");

  return (
    <div className="space-y-6">
      <Card className="!py-4">
        <Steps steps={STEPS} current={step} />
      </Card>

      {step === 0 && (
        <Card className="fade-in">
          <CardHeader title="Token" subtitle="A standard fixed-supply ERC-20: no owner, no mint, no pause, no blacklist, no transfer tax." />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Quiet Token" maxLength={32} /></Field>
            <Field label="Symbol"><Input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="QUIET" maxLength={11} /></Field>
            <Field label="Total supply" hint="Whole tokens, 18 decimals."><Input inputMode="numeric" value={supply} onChange={(e) => setSupply(e.target.value.replace(/[^0-9]/g, ""))} suffix={symbol || "tokens"} /></Field>
            <Field label={`Developer allocation · ${devPct}%`} hint={`Escrowed with the bond and released to your payout only after unlock (max ${(params.data?.maxDevBps ?? 1000) / 100}%). Burned on early exit.`}>
              <input type="range" min={0} max={(params.data?.maxDevBps ?? 1000) / 100} step={0.5} value={devPct} onChange={(e) => setDevPct(Number(e.target.value))} className="mt-3 w-full" />
            </Field>
          </div>
          <Footer err={tokenErr} onNext={() => setStep(1)} />
        </Card>
      )}

      {step === 1 && (
        <Card className="fade-in">
          <CardHeader title="Bond & liquidity" subtitle="One note funds everything: bond + initial liquidity + relayer fee = note size." />
          {notes.length === 0 ? (
            <Notice tone="warn" title="No notes in your vault">
              <Link href="/fund" className="text-violet-300 hover:text-violet-200">Fund a note</Link> first, then let it sit in the pool before launching.
            </Notice>
          ) : (
            <div className="space-y-6">
              <Field label="Funding note">
                <div className="grid gap-2 sm:grid-cols-2">
                  {notes.map((n) => (
                    <NoteChoice key={n.commitment} n={n} selected={noteId === n.commitment} onSelect={() => setNoteId(n.commitment)} />
                  ))}
                </div>
              </Field>
              <div className="grid gap-6 sm:grid-cols-2">
                <Field label={`Bond · ${bondPct}% of note · ${hype(bond)}`} hint={`Minimum ${minBondPct}%. Slashed to holders if liquidity is pulled before unlock.`}>
                  <input type="range" min={minBondPct} max={100 - minLiqPct} step={1} value={bondPct} onChange={(e) => setBondPct(Number(e.target.value))} className="mt-3 w-full" />
                </Field>
                <Field label={`Lock duration · ${lockDays} days`} hint={`${minDays}–${maxDays} days. Bond, LP and dev allocation are custodied until then.`}>
                  <input type="range" min={minDays} max={maxDays} step={1} value={lockDays} onChange={(e) => setLockDays(Number(e.target.value))} className="mt-3 w-full" />
                </Field>
              </div>
              <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
                {[
                  ["Note", hype(denom)],
                  ["Bond", hype(bond)],
                  ["Relayer fee", quote.data ? hype(fee, 6) : "—"],
                  ["Initial liquidity", hype(liquidity)],
                ].map(([k, v]) => (
                  <div key={k} className="bg-ink-900 px-4 py-3">
                    <div className="text-[12px] text-fg-faint">{k}</div>
                    <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-fg">{v}</div>
                  </div>
                ))}
              </div>
              <Notice tone="violet" title="Liquidity restrictions (enforced by contract)">
                100% of LP shares are held by the Launchpad until {lockDays} days after launch. Nobody can remove them early, you included. The only early path is an
                identity-signed exit: it burns the pool&apos;s tokens and your allocation, returns only the HYPE side, and pays the whole bond to holders pro rata.
                {poolTokens > 0n && liquidity > 0n && (
                  <> Opening price: {(Number(formatEther(liquidity)) / Number(formatEther(poolTokens))).toPrecision(4)} HYPE per token.</>
                )}
              </Notice>
            </div>
          )}
          <Footer err={bondErr} onBack={() => setStep(0)} onNext={() => setStep(2)} />
        </Card>
      )}

      {step === 2 && (
        <Card className="fade-in">
          <CardHeader title="Identity & payout" subtitle="Both appear on-chain. Neither needs gas, and neither should be linked to your funding wallet." />
          <div className="space-y-6">
            <div className="rounded-xl border border-line bg-ink-900 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium text-fg">Launch identity</div>
                  <div className="mt-0.5 text-[12px] text-fg-muted">Signs authorizations only. Keep it for a persistent pseudonymous track record.</div>
                </div>
                {identity ? <Mono className="text-violet-300">{short(identity.address, 6)}</Mono> : (
                  <Button size="sm" variant="secondary" onClick={() => vault.update((d) => ({ ...d, identityKey: newIdentityKey() }))}>Create identity</Button>
                )}
              </div>
            </div>
            <Field label="Payout address" hint="Receives the bond, LP shares and dev allocation at unlock. Release is permissionless, so it never has to send a transaction.">
              <div className="space-y-3">
                <Segmented value={payoutMode} onChange={setPayoutMode} options={[{ value: "fresh", label: "Fresh address (recommended)" }, { value: "custom", label: "Custom" }]} />
                {payoutMode === "fresh" ? (
                  <div className="rounded-lg border border-line-strong bg-ink-950 px-3.5 py-3 font-mono text-[12.5px] text-fg">{freshPayout?.address}</div>
                ) : (
                  <Input value={customPayout} onChange={(e) => setCustomPayout(e.target.value.trim())} placeholder="0x…" />
                )}
              </div>
            </Field>
          </div>
          <Footer err={!identity ? "Create a launch identity" : payoutErr} onBack={() => setStep(1)} onNext={() => setStep(3)} />
        </Card>
      )}

      {step === 3 && cfg && note && identity && (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr] fade-in">
          <Card>
            <CardHeader title="Review" subtitle="These parameters are hashed into the EIP-712 message the proof is bound to. Changing any of them invalidates the proof." />
            <KV
              rows={[
                ["Token", `${cfg.name} (${cfg.symbol})`],
                ["Total supply", `${compact(cfg.totalSupply)} ${cfg.symbol}`],
                ["Into liquidity", `${compact(poolTokens)} ${cfg.symbol}`],
                ["Developer allocation", `${devPct}% · locked`],
                ["Note", hype(denom)],
                ["Bond", hype(bond)],
                ["Initial HYPE liquidity", hype(liquidity)],
                ["Relayer fee", hype(fee, 6)],
                ["Lock", duration(cfg.lockDuration)],
                ["Launch identity", <Mono key="i">{short(identity.address, 6)}</Mono>],
                ["Payout", <Mono key="p">{short(cfg.payout, 6)}</Mono>],
                ["Relayer", rinfo.data ? <Mono key="r">{short(rinfo.data.relayer, 6)}</Mono> : "unreachable"],
              ]}
            />
            <Footer onBack={() => setStep(2)} onNext={() => setStep(4)} nextLabel="Authorize deployment" err={!rinfo.data ? "Relayer not reachable" : ready.reasons.includes("Already spent") || !noteStatus.data?.deposited ? "Note not usable" : null} />
          </Card>
          <Card>
            <CardHeader title="Privacy check" />
            {warnings.length === 0 ? (
              <Notice tone="ok">No issues detected. Remember: privacy depends on the anonymity set and on your timing.</Notice>
            ) : (
              <div className="space-y-2">{warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}</div>
            )}
          </Card>
        </div>
      )}

      {step === 4 && cfg && note && identity && rinfo.data && (
        <Deploy cfg={cfg} note={note} relayerAddr={rinfo.data.relayer} fee={fee} payoutKey={payoutMode === "fresh" ? freshPayout : null} onBack={() => setStep(3)} />
      )}
    </div>
  );
}

function Footer({ err, onBack, onNext, nextLabel = "Continue" }: { err?: string | null; onBack?: () => void; onNext: () => void; nextLabel?: string }) {
  return (
    <div className="mt-7 flex flex-col-reverse items-stretch gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
      <div>{onBack && <Button variant="ghost" onClick={onBack}>Back</Button>}</div>
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
        {err && <span className="text-[12.5px] text-fg-faint">{err}</span>}
        <Button onClick={onNext} disabled={!!err}>{nextLabel}</Button>
      </div>
    </div>
  );
}

function NoteChoice({ n, selected, onSelect }: { n: StoredNote; selected: boolean; onSelect: () => void }) {
  const st = useNoteStatus(n);
  const vault = useVault();
  const r = readiness(st.data, vault.data?.prefs.minDepositAgeHours ?? 24);
  return (
    <button onClick={onSelect} className={cx("rounded-xl border p-3.5 text-left transition-all", selected ? "border-violet-500/60 bg-violet-500/[0.07]" : "border-line-strong bg-ink-900 hover:border-white/20")}>
      <div className="flex items-center justify-between">
        <span className="text-[14px] font-semibold tabular-nums text-fg">{hype(BigInt(n.denomination), 2)}</span>
        {st.data?.spent ? <Badge>Spent</Badge> : !st.data?.deposited ? <Badge tone="warn">Not deposited</Badge> : r.ready ? <Badge tone="ok" dot>Ready</Badge> : <Badge tone="violet">Mixing</Badge>}
      </div>
      <div className="mt-1 font-mono text-[11.5px] text-fg-faint">{n.commitment.slice(0, 14)}…</div>
    </button>
  );
}

type Phase = "idle" | "tree" | "sign" | "prove" | "relay" | "track" | "done" | "error";

function Deploy({ cfg, note, relayerAddr, fee, payoutKey, onBack }: { cfg: LaunchConfig; note: StoredNote; relayerAddr: Address; fee: bigint; payoutKey: { address: Address; privateKey: `0x${string}` } | null; onBack: () => void }) {
  const vault = useVault();
  const [phase, setPhase] = useState<Phase>("idle");
  const [err, setErr] = useState<string | null>(null);
  const [job, setJob] = useState<RelayJob | null>(null);
  const d = config.deployment!;

  async function run() {
    setErr(null);
    try {
      const identity = identityAccount(vault.data)!;
      const n = decodeNote(note.text);
      setPhase("tree");
      const leaves = await fetchPoolLeaves(publicClient, n.pool, BigInt(d.startBlock));
      const nonce = (await publicClient.readContract({ address: d.launchpad, abi: launchpadAbi, functionName: "identityNonce", args: [identity.address] })) as bigint;
      const block = await publicClient.getBlock();
      const a: Authorization = { identity: identity.address, identityNonce: nonce, pool: n.pool, relayer: relayerAddr, relayerFee: fee, deadline: block.timestamp + 1800n };
      setPhase("sign");
      const signature = await identity.signTypedData(launchTypedData(config.chainId, d.launchpad, cfg, a));
      setPhase("prove");
      const digest = launchDigest(config.chainId, d.launchpad, cfg, a);
      const origin = window.location.origin;
      const { proof } = await proveLaunch(n, leaves, digest, { wasm: `${origin}/zk/semaphore-20.wasm`, zkey: `${origin}/zk/semaphore-20.zkey` });
      // Persist the payout key before anything is public.
      if (payoutKey) await vault.update((v) => ({ ...v, payouts: [{ ...payoutKey, createdAt: Date.now(), launchName: cfg.name }, ...v.payouts] }));
      setPhase("relay");
      const j = await relayer.launch({ config: cfg, authorization: a, proof, signature }, vault.data?.prefs.relayerUrl);
      await vault.update((v) => ({
        ...v,
        jobs: [{ id: j.id, kind: "launch", createdAt: Date.now(), label: `${cfg.name} (${cfg.symbol})` }, ...v.jobs],
        notes: v.notes.map((x) => (x.commitment === note.commitment ? { ...x, spentInLaunch: j.id } : x)),
      }));
      setJob(j);
      setPhase("track");
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const s = await relayer.job(j.id, vault.data?.prefs.relayerUrl);
        setJob(s);
        if (s.status === "confirmed") return setPhase("done");
        if (s.status === "failed") throw new Error(s.error ?? "Relay failed");
      }
    } catch (e) {
      setErr((e as { shortMessage?: string }).shortMessage ?? (e as Error).message);
      setPhase("error");
    }
  }

  const order: Phase[] = ["tree", "sign", "prove", "relay", "track", "done"];
  const labels: Record<string, string> = {
    tree: "Rebuild the pool Merkle tree locally from public deposits",
    sign: "Sign EIP-712 authorization with the launch identity",
    prove: "Generate the zero-knowledge proof in this browser",
    relay: "Send the proof to the relayer (it simulates first)",
    track: "Relayer submits and pays gas",
    done: "Launch confirmed",
  };
  const idx = order.indexOf(phase);

  return (
    <Card className="fade-in">
      <CardHeader title="Authorize & deploy" subtitle="Nothing leaves this browser except the proof, the signed parameters and the signature." />
      <ol className="space-y-3">
        {order.map((p, i) => {
          const state = phase === "error" && i === Math.max(idx, 0) ? "error" : idx > i || phase === "done" ? "done" : idx === i ? "active" : "todo";
          return (
            <li key={p} className="flex items-center gap-3 text-[13.5px]">
              <span className={cx("grid h-5 w-5 place-items-center rounded-full border text-[10px]", state === "done" && "border-ok/40 bg-ok/10 text-ok", state === "active" && "border-violet-400 text-violet-300", state === "todo" && "border-line-strong text-fg-faint", state === "error" && "border-bad/40 text-bad")}>
                {state === "done" ? "✓" : state === "active" ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-violet-400" /> : i + 1}
              </span>
              <span className={state === "todo" ? "text-fg-faint" : "text-fg"}>{labels[p]}</span>
            </li>
          );
        })}
      </ol>
      {err && <div className="mt-5"><Notice tone="bad" title="Deployment stopped">{err}</Notice></div>}
      {job?.txHash && (
        <div className="mt-5 text-[13px] text-fg-muted">
          Transaction <Mono className="text-fg">{short(job.txHash, 8)}</Mono>
          {txUrl(job.txHash) && <a className="ml-2 text-violet-300" href={txUrl(job.txHash)!} target="_blank" rel="noreferrer noopener">view ↗</a>}
        </div>
      )}
      <div className="mt-7 flex flex-wrap justify-between gap-3 border-t border-line pt-5">
        <Button variant="ghost" onClick={onBack} disabled={phase !== "idle" && phase !== "error"}>Back</Button>
        {phase === "done" && job?.launchId ? (
          <Link href={`/launches/${job.launchId}`}><Button>View public launch page</Button></Link>
        ) : (
          <Button onClick={run} loading={phase !== "idle" && phase !== "error"} disabled={phase !== "idle" && phase !== "error"}>
            {phase === "error" ? "Retry" : "Sign, prove and deploy"}
          </Button>
        )}
      </div>
    </Card>
  );
}
