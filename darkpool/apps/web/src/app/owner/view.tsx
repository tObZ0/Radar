"use client";
import { useState } from "react";
import { useAccount, usePublicClient, useReadContracts, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { CheckCircle2, Circle, Loader2, ShieldCheck } from "lucide-react";
import type { Address, Hex } from "viem";
import { registryAbi, settlementAbi, vaultAbi } from "@darkpool/chain";
import { useDeployment } from "@/lib/hooks";
import { short } from "@/lib/format";
import { Button, Notice, Panel, PanelHeader } from "@/components/ui";
import { ChainGate } from "@/components/gates";
import { TxLink } from "@/components/trade/tx";

const eq = (a?: string, b?: string) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

export function OwnerView() {
  return (
    <Panel>
      <PanelHeader title={<span className="flex items-center gap-2"><ShieldCheck className="size-4 text-accent" /> Contract ownership</span>} subtitle="For the DARKPOOL operator only." />
      <div className="p-5"><ChainGate><Accept /></ChainGate></div>
    </Panel>
  );
}

function Accept() {
  const { address } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { dep } = useDeployment();
  const client = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [txs, setTxs] = useState<Record<string, Hex>>({});

  const contracts = dep ? [
    { name: "Vault", address: dep.vault, abi: vaultAbi },
    { name: "Settlement", address: dep.settlement, abi: settlementAbi },
    { name: "Matcher registry", address: dep.registry, abi: registryAbi },
  ] : [];
  const reads = useReadContracts({
    contracts: contracts.flatMap((c) => [
      { address: c.address, abi: c.abi, functionName: "owner" },
      { address: c.address, abi: c.abi, functionName: "pendingOwner" },
    ]) as never,
    query: { enabled: contracts.length > 0, refetchInterval: 5_000 },
  });
  const data = reads.data as { result?: unknown }[] | undefined;
  const rows = contracts.map((c, i) => ({ ...c, owner: data?.[2 * i]?.result as Address | undefined, pending: data?.[2 * i + 1]?.result as Address | undefined }));
  const allMine = rows.length > 0 && rows.every((r) => eq(r.owner, address));
  const todo = rows.filter((r) => eq(r.pending, address) && !eq(r.owner, address));

  const acceptAll = async () => {
    setBusy(true);
    setErr(null);
    try {
      for (const r of todo) {
        const hash = await writeContractAsync({ address: r.address, abi: r.abi as typeof vaultAbi, functionName: "acceptOwnership" });
        setTxs((t) => ({ ...t, [r.address]: hash }));
        await client!.waitForTransactionReceipt({ hash });
      }
      await reads.refetch();
    } catch (e) {
      setErr(e instanceof Error ? (e as { shortMessage?: string }).shortMessage ?? e.message.split("\n")[0]! : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <ul className="space-y-3">
        {rows.map((r) => {
          const mine = eq(r.owner, address);
          return (
            <li key={r.address} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-bg/60 px-4 py-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">{r.name}</div>
                <div className="num text-xs text-faint">{short(r.address, 6)}</div>
                <div className="mt-1 text-xs text-muted">Owner: <span className="num">{r.owner ? short(r.owner) : "…"}</span>{mine && " (you)"}</div>
                {txs[r.address] && <div className="mt-1 text-xs"><TxLink hash={txs[r.address]!} /></div>}
              </div>
              {mine ? <CheckCircle2 className="size-5 shrink-0 text-buy" /> : busy && todo.some((t) => t.address === r.address) ? <Loader2 className="size-5 shrink-0 animate-spin text-accent" /> : <Circle className="size-5 shrink-0 text-faint" />}
            </li>
          );
        })}
      </ul>

      {allMine ? (
        <Notice tone="buy" title="Done: you own all three contracts.">Nothing else to do here.</Notice>
      ) : todo.length > 0 ? (
        <>
          <Button className="w-full" size="lg" variant="primary" loading={busy} onClick={acceptAll}>
            Accept ownership ({todo.length} wallet confirmation{todo.length > 1 ? "s" : ""})
          </Button>
          <p className="text-xs text-muted">Your wallet will ask you to confirm {todo.length} small transaction{todo.length > 1 ? "s" : ""}, one per contract. Click Confirm each time.</p>
        </>
      ) : address ? (
        <Notice tone="warn">The connected wallet <span className="num">{short(address)}</span> is not the pending owner. Switch to the operator wallet.</Notice>
      ) : (
        <Button className="w-full" size="lg" variant="primary" onClick={openConnectModal}>Connect wallet</Button>
      )}
      {err && <Notice tone="sell">{err}</Notice>}
    </div>
  );
}
