"use client";
import { useState } from "react";
import { useAccount, useBalance, useReadContract, useWriteContract } from "wagmi";
import { formatUnits, parseUnits, zeroAddress, type Address, type Hex } from "viem";
import { useQueryClient } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { Button, Card, Field, Input, Progress, Stat, Badge } from "./ui";
import { GateButton } from "./wallet";
import { AuditNotice, StatusBadge, timing } from "./launches";
import { launchSaleAbi } from "@/lib/abi";
import { erc20Abi } from "@/lib/contracts";
import { addressOf, assetBySymbol } from "@/lib/assets";
import { LAUNCH_CHAIN } from "@/lib/chains";
import { useTx } from "@/lib/tx";
import { fmt, pct } from "@/lib/format";
import type { Project } from "@/lib/types";

export function ParticipatePanel({ p, now }: { p: Project; now: number }) {
  const prog = p.raised / p.hardCap;
  return (
    <Card className="overflow-hidden">
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">{p.saleType === "private" ? "Private sale" : "Public sale"}</span>
          <StatusBadge p={p} />
        </div>
        <div>
          <div className="num text-2xl font-semibold tracking-tight">{fmt(p.raised)} <span className="text-base font-normal text-muted">{p.quote}</span></div>
          <div className="num mt-0.5 text-xs text-muted">of {fmt(p.hardCap)} {p.quote} hard cap · soft cap {fmt(p.softCap)}</div>
          <Progress value={prog} soft={p.softCap / p.hardCap} className="mt-3 h-2" />
          <div className="num mt-2 flex justify-between text-xs text-muted"><span>{pct(prog)} filled</span><span>{timing(p, now)}</span></div>
        </div>
        <div className="grid grid-cols-2 gap-4 border-t border-line pt-4">
          <Stat label="Price" value={`${fmt(p.price)} ${p.quote}`} />
          <Stat label="Contributors" value={fmt(p.contributors, 0)} />
          <Stat label="Min / max" value={`${fmt(p.minContribution)} – ${fmt(p.maxContribution)}`} />
          <Stat label="TGE unlock" value={`${p.tgeBps / 100}%`} sub={p.vestDays ? `then ${p.vestDays}d linear` : "fully unlocked"} />
        </div>
      </div>
      <div className="space-y-3 border-t border-line bg-bg/40 p-5">
        {p.index?.eligible && <div className="rounded-lg border border-lime/25 bg-lime/[0.05] p-3 text-xs text-muted"><span className="text-lime">Index launch.</span> Backing this sale earns Elysium Index shares — a slice of every launch on Aetherpad.</div>}
        <AuditNotice compact />
        {p.source === "demo" ? <DemoAction /> : <LiveActions p={p} />}
      </div>
    </Card>
  );
}

function DemoAction() {
  return (
    <div className="space-y-3">
      <div className="flex gap-2 rounded-lg border border-warn/25 bg-warn/[0.06] p-3 text-xs leading-relaxed text-muted">
        <Info className="mt-0.5 size-3.5 shrink-0 text-warn" />
        This is a sample listing for demo mode. It has no sale contract, so contributions are disabled.
      </div>
      <Button variant="primary" size="lg" className="w-full" disabled>Participate (demo listing)</Button>
    </div>
  );
}

function LiveActions({ p }: { p: Project }) {
  const sale = p.saleAddress as Address;
  const { address } = useAccount();
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const { run, busy } = useTx();
  const [amount, setAmount] = useState("");
  const [proof, setProof] = useState("");
  const asset = assetBySymbol(p.quote);
  const qa = asset ? addressOf(asset) : undefined;
  const native = !qa || qa === zeroAddress;
  const quoteAddr = qa as Address | undefined;
  const { data: bal } = useBalance({ address, chainId: LAUNCH_CHAIN.id, token: native ? undefined : quoteAddr, query: { enabled: Boolean(address) } });

  const q = { enabled: Boolean(address), refetchInterval: 15_000 };
  const rMine = useReadContract({ address: sale, abi: launchSaleAbi, functionName: "contributed", args: [address ?? zeroAddress], chainId: LAUNCH_CHAIN.id, query: q });
  const rClaim = useReadContract({ address: sale, abi: launchSaleAbi, functionName: "claimable", args: [address ?? zeroAddress], chainId: LAUNCH_CHAIN.id, query: q });
  const rAllow = useReadContract({ address: quoteAddr, abi: erc20Abi, functionName: "allowance", args: [address ?? zeroAddress, sale], chainId: LAUNCH_CHAIN.id, query: { ...q, enabled: Boolean(address) && !native } });
  const rProceeds = useReadContract({ address: sale, abi: launchSaleAbi, functionName: "creatorProceeds", chainId: LAUNCH_CHAIN.id, query: { ...q, enabled: Boolean(address) && address?.toLowerCase() === p.creator?.toLowerCase() } });
  const proceeds = (rProceeds.data as bigint | undefined) ?? 0n;
  const mine = (rMine.data as bigint | undefined) ?? 0n;
  const claimable = (rClaim.data as bigint | undefined) ?? 0n;
  const allowance = (rAllow.data as bigint | undefined) ?? 0n;
  const reads = { refetch: () => { rMine.refetch(); rClaim.refetch(); rAllow.refetch(); rProceeds.refetch(); } };
  const refresh = () => { reads.refetch(); qc.invalidateQueries({ queryKey: ["live-launches"] }); qc.invalidateQueries({ queryKey: ["sale", sale] }); };

  let wei = 0n, err = "";
  try { wei = amount ? parseUnits(amount, p.quoteDecimals) : 0n; } catch { err = "Invalid amount"; }
  const n = Number(amount || 0);
  const mineN = Number(formatUnits(mine, p.quoteDecimals));
  if (!err && amount) {
    if (n < p.minContribution) err = `Minimum is ${fmt(p.minContribution)} ${p.quote}`;
    else if (mineN + n > p.maxContribution) err = `Max per wallet is ${fmt(p.maxContribution)} ${p.quote}`;
    else if (p.raised + n > p.hardCap) err = `Only ${fmt(p.hardCap - p.raised)} ${p.quote} left`;
    else if (bal && wei > bal.value) err = "Insufficient balance";
  }
  const proofArr = proof.split(/[\s,]+/).filter(Boolean) as Hex[];
  const needsApprove = !native && wei > allowance;

  const contribute = async () => {
    if (needsApprove) {
      const ok = await run(`Approve ${p.quote}`, () => writeContractAsync({ address: quoteAddr!, abi: erc20Abi, functionName: "approve", args: [sale, wei], chainId: LAUNCH_CHAIN.id }));
      if (!ok) return;
    }
    const rc = await run(`Contribute ${amount} ${p.quote}`, () => writeContractAsync({
      address: sale, abi: launchSaleAbi, functionName: "contribute", args: [wei, proofArr], value: native ? wei : 0n, chainId: LAUNCH_CHAIN.id,
    }));
    if (rc) { setAmount(""); refresh(); }
  };
  const simple = (fn: "claim" | "refund" | "finalize" | "withdrawProceeds", label: string) => async () => {
    const rc = await run(label, () => writeContractAsync({ address: sale, abi: launchSaleAbi, functionName: fn, chainId: LAUNCH_CHAIN.id }));
    if (rc) refresh();
  };

  return (
    <GateButton>
      <div className="space-y-3">
        {mine > 0n && (
          <div className="num flex justify-between rounded-lg border border-line px-3 py-2 text-xs">
            <span className="text-muted">Your contribution</span><span>{fmt(mineN)} {p.quote} → {fmt(mineN / p.price)} {p.symbol}</span>
          </div>
        )}
        {p.status === "live" && (
          <>
            <Field label="Amount" error={err || undefined} hint={bal ? `Balance: ${fmt(Number(formatUnits(bal.value, bal.decimals)), 4)} ${p.quote}` : undefined}>
              <Input inputMode="decimal" placeholder="0.0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} suffix={p.quote} invalid={Boolean(err)} />
            </Field>
            {n > 0 && !err && <div className="num text-xs text-muted">You receive ≈ <span className="text-fg">{fmt(n / p.price)} {p.symbol}</span></div>}
            {p.saleType === "private" && (
              <Field label="Whitelist proof" hint="Merkle proof hashes provided by the project, comma separated.">
                <Input placeholder="0x…, 0x…" value={proof} onChange={(e) => setProof(e.target.value)} />
              </Field>
            )}
            <Button variant="primary" size="lg" className="w-full" disabled={!amount || Boolean(err)} loading={busy} onClick={contribute}>
              {needsApprove ? `Approve & contribute` : "Contribute"}
            </Button>
          </>
        )}
        {p.status === "upcoming" && <Button size="lg" className="w-full" disabled>Sale has not started</Button>}
        {p.status === "ended" && <Button variant="primary" size="lg" className="w-full" loading={busy} onClick={simple("finalize", "Finalize sale")}>Finalize sale</Button>}
        {p.status === "completed" && (
          <Button variant="primary" size="lg" className="w-full" disabled={claimable === 0n} loading={busy} onClick={simple("claim", `Claim ${p.symbol}`)}>
            {claimable > 0n ? `Claim ${fmt(Number(formatUnits(claimable, 18)))} ${p.symbol}` : mine > 0n ? "Nothing claimable yet" : "No allocation"}
          </Button>
        )}
        {(p.status === "failed" || p.status === "cancelled") && (
          <Button variant="danger" size="lg" className="w-full" disabled={mine === 0n} loading={busy} onClick={simple("refund", "Refund contribution")}>
            {mine > 0n ? `Refund ${fmt(mineN)} ${p.quote}` : "No contribution to refund"}
          </Button>
        )}
        {proceeds > 0n && (
          <Button size="lg" className="w-full" loading={busy} onClick={simple("withdrawProceeds", "Withdraw raise proceeds")}>
            Withdraw {fmt(Number(formatUnits(proceeds, p.quoteDecimals)))} {p.quote} proceeds
          </Button>
        )}
        <div className="flex items-center gap-1.5 text-[11px] text-faint"><Badge tone="lime">LIVE</Badge>Reading directly from sale contract</div>
      </div>
    </GateButton>
  );
}
