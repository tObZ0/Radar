"use client";
import { useState } from "react";
import { useAccount, usePublicClient, useReadContracts, useWriteContract } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { formatUnits, parseAbiItem, parseUnits, zeroAddress, type Address, type PublicClient } from "viem";
import { Coins, History } from "lucide-react";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Segmented, Skeleton, Stat, TokenMark } from "@/components/ui";
import { GateButton } from "@/components/wallet";
import { stakingPoolAbi } from "@/lib/abi";
import { STAKING_POOLS, erc20Abi } from "@/lib/contracts";
import { LAUNCH_CHAIN } from "@/lib/chains";
import { QUOTE_ASSETS } from "@/lib/assets";
import { useTx } from "@/lib/tx";
import { dateTime, fmt, short } from "@/lib/format";

export default function StakingPage() {
  return (
    <div className="space-y-6 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Staking</h1>
        <p className="mt-1 text-sm text-muted">Stake supported assets in on-chain reward pools. Yields are derived from each pool's live reward rate — never estimated.</p>
      </div>
      {STAKING_POOLS.length === 0 ? <NoPools /> : STAKING_POOLS.map((p) => <Pool key={p} pool={p} />)}
    </div>
  );
}

function NoPools() {
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <Card>
        <Empty icon={<Coins className="size-5" />} title="No staking pools are live on this network"
          body={<>Pools appear here once a StakingPool contract is deployed on {LAUNCH_CHAIN.name} and added to <code className="text-fg">NEXT_PUBLIC_STAKING_POOLS</code>. No APY is shown until a pool is funded on-chain.</>} />
      </Card>
      <Card>
        <CardHeader title="Candidate staking assets" sub="Pending verification on Elysium" />
        <ul className="divide-y divide-line">
          {QUOTE_ASSETS.slice(0, 3).map((a) => (
            <li key={a.symbol} className="flex items-center gap-3 px-5 py-3">
              <TokenMark symbol={a.symbol} hue={a.hue} size={28} />
              <div className="flex-1 text-sm">{a.name}</div>
              <Badge>Not available</Badge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Pool({ pool }: { pool: Address }) {
  const { address } = useAccount();
  const user = address ?? zeroAddress;
  const base = { address: pool, abi: stakingPoolAbi, chainId: LAUNCH_CHAIN.id } as const;
  const r = useReadContracts({
    query: { refetchInterval: 12_000 },
    contracts: [
      { ...base, functionName: "stakingToken" }, { ...base, functionName: "rewardsToken" }, { ...base, functionName: "totalStaked" },
      { ...base, functionName: "rewardRate" }, { ...base, functionName: "periodFinish" },
      { ...base, functionName: "balanceOf", args: [user] }, { ...base, functionName: "earned", args: [user] },
    ],
  });
  const [stk, rwd, total, rate, finish, bal, earned] = (r.data ?? []).map((x) => x.result) as [Address?, Address?, bigint?, bigint?, bigint?, bigint?, bigint?];
  const meta = useReadContracts({
    query: { enabled: Boolean(stk && rwd) },
    contracts: [
      { address: stk!, abi: erc20Abi, functionName: "symbol", chainId: LAUNCH_CHAIN.id },
      { address: rwd!, abi: erc20Abi, functionName: "symbol", chainId: LAUNCH_CHAIN.id },
      { address: stk!, abi: erc20Abi, functionName: "balanceOf", args: [user], chainId: LAUNCH_CHAIN.id },
      { address: stk!, abi: erc20Abi, functionName: "allowance", args: [user, pool], chainId: LAUNCH_CHAIN.id },
    ],
  });
  const [sSym, rSym, wallet, allowance] = (meta.data ?? []).map((x) => x.result) as [string?, string?, bigint?, bigint?];
  const [mode, setMode] = useState<"stake" | "unstake">("stake");
  const [amt, setAmt] = useState("");
  const { writeContractAsync } = useWriteContract();
  const { run, busy } = useTx();
  const history = useHistory(pool, address);

  if (r.isLoading) return <Skeleton className="h-72 rounded-xl" />;
  if (r.isError || !stk) return <Card className="p-5 text-sm text-danger">Could not read staking pool {short(pool)} on {LAUNCH_CHAIN.name}.</Card>;

  const n = (v?: bigint) => Number(formatUnits(v ?? 0n, 18));
  const active = finish !== undefined && Number(finish) * 1000 > Date.now();
  const perDay = n(rate) * 86400;
  const sameToken = stk.toLowerCase() === rwd?.toLowerCase();
  const apr = active && sameToken && n(total) > 0 ? (n(rate) * 31_536_000) / n(total) : undefined;
  let wei = 0n; try { wei = amt ? parseUnits(amt, 18) : 0n; } catch { /* invalid */ }
  const max = mode === "stake" ? wallet ?? 0n : bal ?? 0n;
  const invalid = wei <= 0n || wei > max;
  const refresh = () => { r.refetch(); meta.refetch(); history.refetch(); };

  const submit = async () => {
    if (mode === "stake" && wei > (allowance ?? 0n)) {
      if (!(await run(`Approve ${sSym}`, () => writeContractAsync({ address: stk, abi: erc20Abi, functionName: "approve", args: [pool, wei], chainId: LAUNCH_CHAIN.id })))) return;
    }
    const rc = await run(`${mode === "stake" ? "Stake" : "Unstake"} ${amt} ${sSym}`, () =>
      writeContractAsync({ ...base, functionName: mode === "stake" ? "stake" : "withdraw", args: [wei] }));
    if (rc) { setAmt(""); refresh(); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        <Card>
          <CardHeader title={<span className="flex items-center gap-2">{sSym ?? "…"} pool <Badge tone={active ? "lime" : "muted"} dot={active}>{active ? "Rewards active" : "No active rewards"}</Badge></span>} sub={`Earn ${rSym ?? "…"} · ${short(pool)}`} />
          <div className="grid grid-cols-2 gap-5 p-5 md:grid-cols-4">
            <Stat label="Total value staked" value={`${fmt(n(total))} ${sSym ?? ""}`} />
            <Stat label="Reward emission" value={active ? `${fmt(perDay)} ${rSym}/day` : "—"} />
            <Stat label="APR" value={apr !== undefined ? `${(apr * 100).toFixed(2)}%` : "—"} sub={apr === undefined ? (sameToken ? "Pool not funded" : "Needs a price feed") : "From on-chain rate"} />
            <Stat label="Period ends" value={finish && finish > 0n ? dateTime(Number(finish) * 1000) : "—"} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Reward history" sub="Your Staked, Withdrawn and RewardPaid events" />
          {!address ? <Empty icon={<History className="size-5" />} title="Connect a wallet to view your history" />
            : history.isLoading ? <div className="p-5"><Skeleton className="h-24" /></div>
              : !history.data?.length ? <Empty title="No activity yet" />
                : (
                  <table className="w-full text-sm">
                    <tbody>
                      {history.data.map((h) => (
                        <tr key={h.hash + h.kind} className="border-b border-line/70 last:border-0">
                          <td className="px-5 py-2.5"><Badge tone={h.kind === "RewardPaid" ? "lime" : "muted"}>{h.kind}</Badge></td>
                          <td className="num px-5 py-2.5 text-right">{fmt(h.amount)} {h.kind === "RewardPaid" ? rSym : sSym}</td>
                          <td className="num px-5 py-2.5 text-right text-xs text-muted">block {h.block.toString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
        </Card>
      </div>
      <Card className="self-start p-5">
        <div className="grid grid-cols-2 gap-4">
          <Stat label="Your stake" value={`${fmt(n(bal))} ${sSym ?? ""}`} />
          <Stat label="Pending rewards" value={`${fmt(n(earned))} ${rSym ?? ""}`} />
        </div>
        <div className="mt-5 space-y-3 border-t border-line pt-5">
          <Segmented value={mode} onChange={(m) => { setMode(m); setAmt(""); }} options={[{ value: "stake", label: "Stake" }, { value: "unstake", label: "Unstake" }]} />
          <Field label="Amount" hint={`Available: ${fmt(n(max))} ${sSym ?? ""}`}>
            <Input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.0"
              suffix={<button type="button" className="text-lime" onClick={() => setAmt(formatUnits(max, 18))}>MAX</button>} />
          </Field>
          <GateButton>
            <div className="space-y-2">
              <Button variant="primary" size="lg" className="w-full" disabled={invalid} loading={busy} onClick={submit}>{mode === "stake" ? "Stake" : "Unstake"}</Button>
              <Button size="lg" className="w-full" disabled={!earned} loading={busy}
                onClick={async () => { if (await run(`Claim ${rSym}`, () => writeContractAsync({ ...base, functionName: "getReward" }))) refresh(); }}>
                Claim rewards
              </Button>
            </div>
          </GateButton>
        </div>
      </Card>
    </div>
  );
}

function useHistory(pool: Address, user?: Address) {
  const client = usePublicClient({ chainId: LAUNCH_CHAIN.id });
  return useQuery({
    queryKey: ["stake-history", pool, user],
    enabled: Boolean(client && user),
    queryFn: async () => {
      const c = client as PublicClient;
      const evs = ["event Staked(address indexed user, uint256 amount)", "event Withdrawn(address indexed user, uint256 amount)", "event RewardPaid(address indexed user, uint256 reward)"] as const;
      const all = await Promise.all(evs.map((e) => c.getLogs({ address: pool, event: parseAbiItem(e), args: { user }, fromBlock: "earliest" }).catch(() => [])));
      return all.flatMap((logs, i) => logs.map((l) => ({
        kind: (["Staked", "Withdrawn", "RewardPaid"] as const)[i]!, block: l.blockNumber, hash: l.transactionHash,
        amount: Number(formatUnits(((l.args as { amount?: bigint; reward?: bigint }).amount ?? (l.args as { reward?: bigint }).reward) ?? 0n, 18)),
      }))).sort((a, b) => Number(b.block - a.block)).slice(0, 25);
    },
  });
}
