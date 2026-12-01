"use client";
import { use, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { erc20Abi, formatEther, parseEther, type Address } from "viem";
import { launchPairAbi, launchpadAbi } from "@nocturne/sdk";
import { Card, CardHeader, KV, Badge, Button, Input, Notice, Segmented, Skeleton, AddressLink, Mono, Copy, Empty } from "@/components/ui";
import { RequireDeployment } from "@/components/gates";
import { statusBadge, price } from "@/components/launch-card";
import { useLaunch, useLaunchTx } from "@/lib/launches";
import { publicClient } from "@/lib/client";
import { config, txUrl } from "@/lib/config";
import { compact, dateTime, duration, hype, relative } from "@/lib/format";
import { useWallet } from "@/lib/providers";

export default function LaunchDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const launchId = /^[0-9]+$/.test(id) ? BigInt(id) : null;
  return (
    <RequireDeployment>
      <Detail id={launchId} />
    </RequireDeployment>
  );
}

function Detail({ id }: { id: bigint | null }) {
  const q = useLaunch(id);
  const tx = useLaunchTx(id);
  const comp = useQuery({
    queryKey: ["comp", id?.toString()],
    enabled: q.data?.status === 3,
    queryFn: async () => {
      const r = (await publicClient.readContract({ address: config.deployment!.launchpad, abi: launchpadAbi, functionName: "compensation", args: [id!] })) as readonly [bigint, bigint, bigint];
      return { pool: r[0], eligible: r[1], paid: r[2] };
    },
  });
  if (id === null) return <Empty title="Invalid launch id" />;
  if (q.isLoading) return <Skeleton className="h-96 rounded-2xl" />;
  if (!q.data) return <Empty title="Launch not found">{q.error ? (q.error as Error).message : "No launch with this id."}</Empty>;
  const l = q.data;
  const p = price(l);
  const fundedByRelayer = tx.data && tx.data.from.toLowerCase() !== l.identity.toLowerCase() && tx.data.from.toLowerCase() !== l.payout.toLowerCase();

  return (
    <div className="fade-in">
      <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-2xl border border-line-strong bg-ink-750 font-mono text-[16px] font-semibold text-violet-300">{l.symbol.slice(0, 2)}</div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-fg">{l.name}</h1>
              {statusBadge(l)}
            </div>
            <div className="mt-1 text-[13px] text-fg-muted">${l.symbol} · launch #{l.id.toString()} · {dateTime(l.createdAt)}</div>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <div className="text-[12px] text-fg-faint">Price</div>
          <div className="text-[22px] font-semibold tabular-nums text-fg">{p ? `${p.toPrecision(4)} HYPE` : "—"}</div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Developer bond" subtitle="Held by the Launchpad contract. Publicly verifiable, no wallet disclosure needed." />
            <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Mini k="Bond" v={hype(l.bondAmount, 3)} />
              <Mini k="Lock" v={duration(l.unlockAt - l.createdAt)} />
              <Mini k={l.status === 1 ? "Unlocks" : "Unlocked"} v={relative(l.unlockAt)} />
              <Mini k="Status" v={["—", "Locked", "Released", "Slashed"][l.status]} />
            </div>
            <LockBar start={l.createdAt} end={l.unlockAt} status={l.status} />
            <div className="mt-5">
              <KV
                rows={[
                  ["Unlock time", dateTime(l.unlockAt)],
                  ["Penalty for early liquidity removal", "100% of bond to token holders, pro rata"],
                  ["Developer allocation", l.devAllocation > 0n ? `${compact(l.devAllocation)} ${l.symbol} · escrowed until unlock` : "None"],
                  ["Payout on release", <AddressLink key="p" address={l.payout} />],
                ]}
              />
            </div>
            {l.status === 3 && comp.data && <Compensation id={l.id} token={l.token} symbol={l.symbol} comp={comp.data} />}
          </Card>

          <Card>
            <CardHeader title="Liquidity" subtitle="Protocol-owned constant-product pool. 100% of LP shares custodied by the Launchpad while locked." />
            <KV
              rows={[
                ["HYPE reserve", hype(l.reserveNative, 4)],
                [`${l.symbol} reserve`, `${compact(l.reserveToken)} ${l.symbol}`],
                ["Initial HYPE liquidity", hype(l.liquidityNative, 4)],
                ["Initial token liquidity", `${compact(l.liquidityTokens)} ${l.symbol}`],
                ["LP shares in escrow", l.status === 1 ? compact(l.lpShares) : "0 (released)"],
                ["Swap fee", "0.30% to LP"],
                ["Pair", <AddressLink key="pair" address={l.pair} />],
              ]}
            />
          </Card>

          <Card>
            <CardHeader title="Token" />
            <KV
              rows={[
                ["Contract", <AddressLink key="t" address={l.token} />],
                ["Total supply", `${compact(l.totalSupply)} ${l.symbol}`],
                ["Decimals", "18"],
                ["Owner", "None"],
                ["Mint after launch", <Badge key="m" tone="ok">Impossible</Badge>],
                ["Pause / blacklist / transfer tax", <Badge key="b" tone="ok">None</Badge>],
                ["Upgradeable", <Badge key="u" tone="ok">No</Badge>],
              ]}
            />
          </Card>
        </div>

        <div className="space-y-6">
          {l.status !== 3 && <Swap l={l} />}
          <Card>
            <CardHeader title="Privacy verification" />
            <div className="space-y-3 text-[13px]">
              <Check ok label="Funded by a zero-knowledge note spend" detail={<>Nullifier <Copy value={l.nullifier.toString()} display={`${l.nullifier.toString().slice(0, 12)}…`} /></>} />
              <Check ok={!!fundedByRelayer} label="Submitted by a relayer, not by the identity or payout" detail={tx.data ? <>from <AddressLink address={tx.data.from} /></> : "loading…"} />
              <Check ok label="Funding wallet not recorded on-chain" detail="The launch record has no depositor field." />
              <div className="pt-2">
                <KV
                  rows={[
                    ["Launch identity", <AddressLink key="i" address={l.identity} />],
                    ["Shielded pool", <AddressLink key="pool" address={l.pool} />],
                    ["Note size", hype(l.poolDenomination, 2)],
                    [
                      "Launch transaction",
                      tx.data ? (
                        txUrl(tx.data.hash) ? <a key="x" href={txUrl(tx.data.hash)!} target="_blank" rel="noreferrer noopener" className="font-mono text-[12.5px] text-violet-300">{tx.data.hash.slice(0, 10)}… ↗</a> : <Copy key="x" value={tx.data.hash} display={`${tx.data.hash.slice(0, 10)}…`} />
                      ) : "—",
                    ],
                  ]}
                />
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Mini({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-[12px] text-fg-faint">{k}</div>
      <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-fg">{v}</div>
    </div>
  );
}

function LockBar({ start, end, status }: { start: bigint; end: bigint; status: number }) {
  const now = Date.now() / 1000;
  const pct = status !== 1 ? 100 : Math.min(100, Math.max(0, ((now - Number(start)) / Number(end - start)) * 100));
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
      <div className={status === 3 ? "h-full bg-bad/70" : "h-full bg-violet-500"} style={{ width: `${pct}%` }} />
    </div>
  );
}

function Check({ ok, label, detail }: { ok: boolean; label: string; detail?: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className={ok ? "mt-0.5 text-ok" : "mt-0.5 text-warn"}>{ok ? "✓" : "!"}</span>
      <div>
        <div className="text-fg">{label}</div>
        {detail && <div className="mt-0.5 text-[12px] text-fg-muted">{detail}</div>}
      </div>
    </div>
  );
}

function Swap({ l }: { l: { pair: Address; token: Address; symbol: string; reserveNative: bigint; reserveToken: bigint } }) {
  const w = useWallet();
  const qc = useQueryClient();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amt, setAmt] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  let amountIn = 0n;
  try {
    amountIn = amt ? parseEther(amt) : 0n;
  } catch {
    amountIn = 0n;
  }
  const out = useQuery({
    queryKey: ["quote", l.pair, side, amountIn.toString()],
    enabled: amountIn > 0n,
    queryFn: () => publicClient.readContract({ address: l.pair, abi: launchPairAbi, functionName: side === "buy" ? "quoteNativeIn" : "quoteTokenIn", args: [amountIn] }) as Promise<bigint>,
  });
  async function go() {
    if (!w.walletClient || !w.account || !out.data) return;
    setBusy(true);
    setMsg(null);
    try {
      await w.ensureChain();
      const minOut = (out.data * 99n) / 100n; // 1% slippage
      // Use chain time, not the local clock, for the deadline.
      const deadline = (await publicClient.getBlock()).timestamp + 600n;
      let hash: `0x${string}`;
      if (side === "buy") {
        hash = await w.walletClient.writeContract({ address: l.pair, abi: launchPairAbi, functionName: "swapExactNativeForTokens", args: [minOut, w.account, deadline], value: amountIn, account: w.account, chain: w.walletClient.chain });
      } else {
        const allowance = await publicClient.readContract({ address: l.token, abi: erc20Abi, functionName: "allowance", args: [w.account, l.pair] });
        if (allowance < amountIn) {
          const ah = await w.walletClient.writeContract({ address: l.token, abi: erc20Abi, functionName: "approve", args: [l.pair, amountIn], account: w.account, chain: w.walletClient.chain });
          await publicClient.waitForTransactionReceipt({ hash: ah });
        }
        hash = await w.walletClient.writeContract({ address: l.pair, abi: launchPairAbi, functionName: "swapExactTokensForNative", args: [amountIn, minOut, w.account, deadline], account: w.account, chain: w.walletClient.chain });
      }
      const r = await publicClient.waitForTransactionReceipt({ hash });
      setMsg(r.status === "success" ? { tone: "ok", text: "Swap confirmed" } : { tone: "bad", text: "Swap reverted" });
      setAmt("");
      qc.invalidateQueries();
    } catch (e) {
      setMsg({ tone: "bad", text: (e as { shortMessage?: string }).shortMessage ?? (e as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <CardHeader title="Trade" action={<Segmented value={side} onChange={(v) => { setSide(v); setAmt(""); }} options={[{ value: "buy", label: "Buy" }, { value: "sell", label: "Sell" }]} />} />
      <div className="space-y-3">
        <Input inputMode="decimal" placeholder="0.0" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} suffix={side === "buy" ? "HYPE" : l.symbol} />
        <div className="flex justify-between text-[12.5px] text-fg-muted">
          <span>You receive (min, 1% slippage)</span>
          <span className="tabular-nums text-fg">{out.data ? `${Number(formatEther((out.data * 99n) / 100n)).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${side === "buy" ? l.symbol : "HYPE"}` : "—"}</span>
        </div>
        {w.account ? (
          <Button className="w-full" onClick={go} loading={busy} disabled={!out.data}>{side === "buy" ? `Buy ${l.symbol}` : `Sell ${l.symbol}`}</Button>
        ) : (
          <Button className="w-full" variant="secondary" onClick={() => w.connect()}>Connect wallet to trade</Button>
        )}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </div>
    </Card>
  );
}

function Compensation({ id, token, symbol, comp }: { id: bigint; token: Address; symbol: string; comp: { pool: bigint; eligible: bigint; paid: bigint } }) {
  const w = useWallet();
  const qc = useQueryClient();
  const bal = useQuery({
    queryKey: ["bal", token, w.account],
    enabled: !!w.account,
    queryFn: () => publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [w.account!] }),
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const claimable = bal.data && comp.eligible > 0n ? (bal.data * comp.pool) / comp.eligible : 0n;
  return (
    <div className="mt-5 rounded-xl border border-bad/25 bg-bad/[0.05] p-4">
      <div className="text-[13.5px] font-medium text-fg">Slashed bond: holder compensation</div>
      <p className="mt-1 text-[12.5px] text-fg-muted">
        {hype(comp.pool, 4)} available at {comp.eligible > 0n ? (Number(comp.pool) / Number(comp.eligible)).toExponential(3) : "—"} HYPE per {symbol}. {hype(comp.paid, 4)} paid so far. Claiming burns your tokens.
      </p>
      {w.account && bal.data !== undefined && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="text-[12.5px] text-fg-muted">You hold {compact(bal.data)} {symbol} → <span className="text-fg">{hype(claimable, 6)}</span></span>
          <Button
            size="sm"
            disabled={!bal.data}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                const lp = config.deployment!.launchpad;
                const ah = await w.walletClient!.writeContract({ address: token, abi: erc20Abi, functionName: "approve", args: [lp, bal.data!], account: w.account!, chain: w.walletClient!.chain });
                await publicClient.waitForTransactionReceipt({ hash: ah });
                const h = await w.walletClient!.writeContract({ address: lp, abi: launchpadAbi, functionName: "claimCompensation", args: [id, bal.data!], account: w.account!, chain: w.walletClient!.chain });
                await publicClient.waitForTransactionReceipt({ hash: h });
                qc.invalidateQueries();
              } catch (e) {
                setErr((e as { shortMessage?: string }).shortMessage ?? (e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Claim
          </Button>
        </div>
      )}
      {err && <div className="mt-2 text-[12px] text-bad">{err}</div>}
    </div>
  );
}

