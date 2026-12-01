"use client";
import { useState } from "react";
import { erc20Abi, maxUint256, parseUnits, type Hex } from "viem";
import { useAccount, useReadContract, useWriteContract } from "wagmi";
import { vaultAbi } from "@darkpool/chain";
import { useBalances, useDeployment } from "@/lib/hooks";
import { fmtAmount } from "@/lib/format";
import { Button, Input, KV, Panel, PanelHeader, Segmented } from "../ui";
import { ChainGate } from "../gates";
import { TxStatus } from "./tx";

type Asset = "HYPE" | "WHYPE" | "USDC";

export function BalancesPanel({ className }: { className?: string }) {
  const b = useBalances();
  const { tokens } = useDeployment();
  return (
    <Panel className={className}>
      <PanelHeader title="Balances" subtitle="Read from chain. Trading uses your vault balance." />
      <div className="px-4 py-2">
        <ChainGate compact>
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1.5 py-1 text-[13px]">
            <span className="text-[11px] uppercase tracking-wider text-faint">Asset</span>
            <span className="text-right text-[11px] uppercase tracking-wider text-faint">Wallet</span>
            <span className="text-right text-[11px] uppercase tracking-wider text-faint">Vault</span>
            <span className="text-muted">HYPE <span className="text-faint">(gas)</span></span>
            <span className="num text-right">{fmtAmount(b.native, 18)}</span>
            <span className="num text-right text-faint">—</span>
            <span className="text-muted">{tokens?.base.symbol}</span>
            <span className="num text-right">{fmtAmount(b.walletBase, 18)}</span>
            <span className="num text-right text-fg">{fmtAmount(b.vaultBase, 18)}</span>
            <span className="text-muted">{tokens?.quote.symbol}</span>
            <span className="num text-right">{fmtAmount(b.walletQuote, 6, 2)}</span>
            <span className="num text-right text-fg">{fmtAmount(b.vaultQuote, 6, 2)}</span>
          </div>
          <VaultActions onDone={b.refetch} />
        </ChainGate>
      </div>
    </Panel>
  );
}

export function VaultActions({ onDone }: { onDone?: () => void }) {
  const { address } = useAccount();
  const { dep, tokens } = useDeployment();
  const b = useBalances();
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [asset, setAsset] = useState<Asset>("USDC");
  const [amount, setAmount] = useState("");
  const [hash, setHash] = useState<Hex>();
  const [err, setErr] = useState<string | null>(null);
  const { writeContractAsync, isPending } = useWriteContract();
  const token = asset === "USDC" ? tokens?.quote : tokens?.base;
  const allowance = useReadContract({
    address: token?.address, abi: erc20Abi, functionName: "allowance",
    args: address && dep ? [address, dep.vault] : undefined, query: { enabled: Boolean(address && dep && token && asset !== "HYPE") },
  });
  const capRead = useReadContract({ address: dep?.vault, abi: vaultAbi, functionName: "depositCap", args: token ? [token.address] : undefined, query: { enabled: Boolean(dep && token) } });
  const totalRead = useReadContract({ address: dep?.vault, abi: vaultAbi, functionName: "totalInternal", args: token ? [token.address] : undefined, query: { enabled: Boolean(dep && token), refetchInterval: 15_000 } });
  if (!dep || !tokens || !token) return null;
  const cap = capRead.data as bigint | undefined;
  const capRoom = cap && cap > 0n && totalRead.data !== undefined ? (cap > (totalRead.data as bigint) ? cap - (totalRead.data as bigint) : 0n) : undefined;

  let parsed: bigint | null = null;
  try { parsed = amount ? parseUnits(amount, token.decimals) : null; } catch { parsed = null; }
  const max = mode === "deposit"
    ? asset === "HYPE" ? b.native : asset === "WHYPE" ? b.walletBase : b.walletQuote
    : asset === "USDC" ? b.vaultQuote : b.vaultBase;
  const needsApproval = mode === "deposit" && asset !== "HYPE" && parsed !== null && (allowance.data ?? 0n) < parsed;
  const over = parsed !== null && max !== undefined && parsed > max;
  const overCap = mode === "deposit" && parsed !== null && capRoom !== undefined && parsed > capRoom;

  const run = async () => {
    if (!parsed || parsed <= 0n || !address) return;
    setErr(null);
    try {
      let h: Hex;
      if (needsApproval) {
        h = await writeContractAsync({ address: token.address, abi: erc20Abi, functionName: "approve", args: [dep.vault, maxUint256] });
        setHash(h);
        return;
      }
      if (mode === "deposit") {
        h = asset === "HYPE"
          ? await writeContractAsync({ address: dep.vault, abi: vaultAbi, functionName: "depositNative", value: parsed })
          : await writeContractAsync({ address: dep.vault, abi: vaultAbi, functionName: "deposit", args: [token.address, parsed] });
      } else {
        h = asset === "HYPE"
          ? await writeContractAsync({ address: dep.vault, abi: vaultAbi, functionName: "withdrawNative", args: [parsed, address] })
          : await writeContractAsync({ address: dep.vault, abi: vaultAbi, functionName: "withdraw", args: [token.address, parsed, address] });
      }
      setHash(h);
      setAmount("");
    } catch (e) {
      setErr(e instanceof Error ? (e as { shortMessage?: string }).shortMessage ?? e.message.split("\n")[0]! : String(e));
    }
  };

  return (
    <div className="mt-3 border-t border-line pt-3">
      <Segmented value={mode} onChange={(v) => { setMode(v); setHash(undefined); }} options={[{ value: "deposit", label: "Deposit" }, { value: "withdraw", label: "Withdraw" }]} />
      <div className="mt-2 grid grid-cols-3 gap-1">
        {(["HYPE", "WHYPE", "USDC"] as Asset[]).map((a) => (
          <button key={a} type="button" onClick={() => setAsset(a)} className={`h-8 rounded-md border text-xs ${asset === a ? "border-accent-line bg-accent-soft text-fg" : "border-line text-muted hover:text-fg"}`}>
            {a}
          </button>
        ))}
      </div>
      <div className="mt-2">
        <Input
          name={`vault-${mode}`}
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
          placeholder="0.00"
          inputMode="decimal"
          suffix={<button type="button" className="text-accent hover:text-accent-strong" onClick={() => max !== undefined && setAmount(fmtAmount(max, token.decimals, token.decimals).replace(/,/g, ""))}>Max</button>}
          error={over ? "Exceeds available balance" : overCap ? "Exceeds the remaining guarded-launch deposit cap" : null}
        />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-faint">
        {asset === "HYPE"
          ? mode === "deposit" ? "Native HYPE is wrapped to WHYPE inside the vault." : "Withdraws your vault WHYPE as native HYPE."
          : "Deposits and withdrawals are public on-chain. Do them at a different time from your trades to weaken timing links."}
      </p>
      {mode === "deposit" && capRoom !== undefined && (
        <p className="mt-2 text-xs text-warn">Guarded launch: vault cap {fmtAmount(cap, token.decimals, 0)} {token.symbol}, {fmtAmount(capRoom, token.decimals, 2)} remaining. Withdrawals are never capped.</p>
      )}
      <Button className="mt-3 w-full" variant="primary" disabled={!parsed || parsed <= 0n || over || overCap} loading={isPending} onClick={run}>
        {needsApproval ? `Approve ${asset}` : mode === "deposit" ? `Deposit ${asset}` : `Withdraw ${asset}`}
      </Button>
      {err && <p className="mt-2 text-xs text-sell">{err}</p>}
      <TxStatus hash={hash} onDone={() => { void allowance.refetch(); void totalRead.refetch(); onDone?.(); }} />
      <p className="mt-3 text-xs text-muted">Withdrawals: <span className="text-buy">always available, cannot be paused.</span></p>
    </div>
  );
}
