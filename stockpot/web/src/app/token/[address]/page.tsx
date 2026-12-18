"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { formatUnits, isAddress, parseEther, parseUnits, type Address } from "viem";
import { useAccount, useBlock, usePublicClient, useReadContract, useReadContracts, useWriteContract } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { launchpadAbi, tokenAbi, vaultAbi } from "@stockpot/abi";
import { contracts, ETH_ASSET, explorerLink } from "@/lib/config";
import { useAssets, useFees, useToken } from "@/lib/hooks";
import { countdown, fmtEth, fmtTokens, pct, short } from "@/lib/format";
import { BasketBreakdownFromChain } from "@/components/basket-bar";
import { ConnectButton } from "@/components/connect";

export default function TokenPage({ params }: { params: Promise<{ address: string }> }) {
  const { address: raw } = use(params);
  if (!isAddress(raw)) return <Shell><p className="text-muted">That isn&apos;t a token address.</p></Shell>;
  return <TokenView token={raw as Address} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-6xl px-5 py-10">{children}</div>;
}

function TokenView({ token }: { token: Address }) {
  const { token: t, isLoading, refetch } = useToken(token);
  const price = useReadContract({ address: contracts.launchpad, abi: launchpadAbi, functionName: "priceOf", args: [token], query: { enabled: !!contracts.launchpad } });
  const nextAt = useReadContract({ address: contracts.vault, abi: vaultAbi, functionName: "nextRoundAt", args: [token], query: { enabled: !!contracts.vault } });
  const block = useBlock({ watch: true });
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  if (isLoading) return <Shell><div className="h-64 animate-pulse rounded-2xl bg-card" /></Shell>;
  if (!t?.launch || t.launch.creator === "0x0000000000000000000000000000000000000000") {
    return <Shell><p className="text-muted">This address isn&apos;t a Stockpot token.</p></Shell>;
  }
  const l = t.launch;
  const progress = pct(l.tokensSold, l.curveSupply);
  // chain time can drift from the wall clock on devnets; count down against chain time when known
  const chainNow = block.data ? Number(block.data.timestamp) + Math.max(0, now - Math.floor(Date.now() / 1000)) : now;
  const due = nextAt.data ? Number(nextAt.data) : 0;
  const m = t.meta;

  return (
    <Shell>
      <Link href="/#explore" className="text-sm text-muted hover:text-ink">← All projects</Link>
      <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <div className="rounded-2xl border border-line bg-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight">{t.name}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-sm text-muted">
                  ${t.symbol}
                  <span className="rounded-full bg-pot-soft px-2 py-0.5 font-sans text-xs font-semibold text-pot">{m?.category ?? "Project"}</span>
                  {l.migrated && <span className="rounded-full bg-gold-soft px-2 py-0.5 font-sans text-xs font-semibold text-[#7a5c12]">Graduated</span>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                {m?.website && <Ext href={m.website}>Website</Ext>}
                {m?.docs && <Ext href={m.docs}>Docs</Ext>}
                {m?.x && <Ext href={m.x}>X</Ext>}
              </div>
            </div>
            <p className="mt-4 whitespace-pre-line leading-relaxed text-muted">{m?.description || "No description provided."}</p>
            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-5 sm:grid-cols-4">
              <Stat label="Market cap (FDV)" value={price.data !== undefined ? `${fmtEth(price.data * 1_000_000_000n, 3)} ETH` : "—"} />
              <Stat label="Curve ETH" value={`${fmtEth(l.realEth)} ETH`} />
              <Stat label="Holders paid so far" value={`${fmtEth(t.distributed)} ETH`} />
              <Stat label="Rounds" value={String(t.rounds ?? 0n)} />
            </div>
            {!l.migrated && (
              <div className="mt-5">
                <div className="flex justify-between text-xs text-muted">
                  <span>Bonding curve</span>
                  <span className="font-mono">{progress.toFixed(2)}% · graduates at 100%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
                  <div className="h-full rounded-full bg-gold" style={{ width: `${Math.min(100, progress)}%` }} />
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-pot p-6 text-white">
              <div className="text-sm text-white/70">In the stockpot now</div>
              <div className="mt-1 font-mono text-3xl font-bold">{fmtEth(t.pot)} ETH</div>
              <div className="mt-4 text-sm text-white/70">Next round</div>
              <div className="font-mono text-xl font-semibold">{due === 0 || due <= chainNow ? "due now" : countdown(due, chainNow)}</div>
              <p className="mt-4 text-xs leading-relaxed text-white/60">
                Paid to the top 100 wallets by the lowest balance they held over the past hour. Curve, vault, pools and vesting are
                excluded.
              </p>
            </div>
            <div className="rounded-2xl border border-line bg-card p-6">
              <div className="font-bold">Holder basket</div>
              <p className="mt-0.5 text-sm text-muted">Each round the whole pot is spent in these proportions.</p>
              {t.basket && <div className="mt-4"><BasketBreakdownFromChain assets={t.basket.assets} weights={t.basket.weights} potWei={t.pot} /></div>}
            </div>
          </div>

          <Payouts token={token} />
          <ProjectFacts token={token} treasury={l.treasury} vesting={l.vesting} creator={l.creator} createdAt={l.createdAt} />
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          {l.migrated ? (
            <div className="rounded-2xl border border-line bg-card p-5 text-sm text-muted">
              This token graduated. Its liquidity is now on the DEX, and the bonding curve is closed.
            </div>
          ) : (
            <TradePanel token={token} symbol={t.symbol} onDone={() => { void refetch(); void price.refetch(); }} />
          )}
          <MyRewards token={token} basket={t.basket?.assets ?? []} />
        </aside>
      </div>
    </Shell>
  );
}

function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="rounded-full border border-line px-3 py-1 hover:border-ink">
      {children} ↗
    </a>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 font-mono font-semibold">{value}</div>
    </div>
  );
}

function TradePanel({ token, symbol, onDone }: { token: Address; symbol: string; onDone: () => void }) {
  const { address, isConnected } = useAccount();
  const client = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const { feeBps, split } = useFees();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState(2);
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);

  const bal = useReadContracts({
    contracts: [
      { address: token, abi: tokenAbi, functionName: "balanceOf", args: [address!] },
      { address: token, abi: tokenAbi, functionName: "allowance", args: [address!, contracts.launchpad!] },
    ],
    query: { enabled: !!address && !!contracts.launchpad },
  });
  const tokenBal = bal.data?.[0]?.result;
  const allowance = bal.data?.[1]?.result ?? 0n;

  let parsed: bigint | undefined;
  try {
    parsed = amount ? (side === "buy" ? parseEther(amount) : parseUnits(amount, 18)) : undefined;
  } catch {
    parsed = undefined;
  }

  const quote = useQuery({
    queryKey: ["quote", token, side, parsed?.toString()],
    enabled: !!client && !!parsed && parsed > 0n && !!contracts.launchpad,
    queryFn: async () => {
      const fn = side === "buy" ? "quoteBuy" : "quoteSell";
      const [out, fee] = await client!.readContract({ address: contracts.launchpad!, abi: launchpadAbi, functionName: fn, args: [token, parsed!] });
      return { out, fee };
    },
  });
  const minOut = quote.data ? (quote.data.out * BigInt(100 - slippage)) / 100n : 0n;

  async function trade() {
    if (!parsed || !client || !contracts.launchpad) return;
    setBusy(true);
    setMsg(undefined);
    try {
      let hash: `0x${string}`;
      if (side === "buy") {
        hash = await writeContractAsync({ address: contracts.launchpad, abi: launchpadAbi, functionName: "buy", args: [token, minOut], value: parsed });
      } else {
        if (allowance < parsed) {
          setMsg("Approving…");
          const ah = await writeContractAsync({ address: token, abi: tokenAbi, functionName: "approve", args: [contracts.launchpad, parsed] });
          await client.waitForTransactionReceipt({ hash: ah });
        }
        hash = await writeContractAsync({ address: contracts.launchpad, abi: launchpadAbi, functionName: "sell", args: [token, parsed, minOut] });
      }
      setMsg("Confirming…");
      const r = await client.waitForTransactionReceipt({ hash });
      setMsg(r.status === "success" ? "Done." : "Transaction reverted.");
      setAmount("");
      void bal.refetch();
      onDone();
    } catch (err) {
      setMsg((err as { shortMessage?: string }).shortMessage ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <div className="grid grid-cols-2 rounded-full bg-paper p-1 text-sm font-semibold">
        {(["buy", "sell"] as const).map((s) => (
          <button key={s} onClick={() => { setSide(s); setAmount(""); }} className={`rounded-full py-2 capitalize ${side === s ? (s === "buy" ? "bg-pot text-white" : "bg-ink text-paper") : "text-muted"}`}>
            {s}
          </button>
        ))}
      </div>
      <label className="mt-4 block">
        <span className="flex justify-between text-xs text-muted">
          <span>{side === "buy" ? "You pay (ETH)" : `You sell (${symbol})`}</span>
          {side === "sell" && tokenBal !== undefined && (
            <button className="font-mono hover:text-ink" onClick={() => setAmount(formatUnits(tokenBal, 18))}>bal {fmtTokens(tokenBal)}</button>
          )}
        </span>
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.0" className="mt-1.5 w-full rounded-xl border border-line bg-paper px-3.5 py-3 font-mono text-lg" />
      </label>
      <div className="mt-3 space-y-1 text-sm">
        <div className="flex justify-between">
          <span className="text-muted">You receive</span>
          <span className="font-mono">{quote.data ? (side === "buy" ? `${fmtTokens(quote.data.out)} ${symbol}` : `${fmtEth(quote.data.out)} ETH`) : "—"}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-muted">Fee ({feeBps / 100}%, {split.holders / 100}%+ of it fills the stockpot)</span>
          <span className="font-mono">{quote.data ? `${fmtEth(quote.data.fee, 6)} ETH` : "—"}</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted">Max slippage</span>
          <span className="flex gap-1">
            {[1, 2, 5].map((s) => (
              <button key={s} onClick={() => setSlippage(s)} className={`rounded-full px-2 py-0.5 font-mono ${slippage === s ? "bg-ink text-paper" : "bg-paper"}`}>{s}%</button>
            ))}
          </span>
        </div>
      </div>
      <div className="mt-4">
        {isConnected ? (
          <button onClick={trade} disabled={busy || !parsed || !quote.data} className={`w-full rounded-full py-3 font-semibold text-white disabled:opacity-40 ${side === "buy" ? "bg-pot" : "bg-ink"}`}>
            {busy ? "Working…" : side === "buy" ? `Buy ${symbol}` : `Sell ${symbol}`}
          </button>
        ) : (
          <div className="flex justify-center"><ConnectButton /></div>
        )}
        {msg && <p className="mt-2 break-words text-xs text-muted">{msg}</p>}
      </div>
    </div>
  );
}

function MyRewards({ token, basket }: { token: Address; basket: readonly Address[] }) {
  const { address } = useAccount();
  const { symbolOf } = useAssets();
  const { writeContractAsync } = useWriteContract();
  const claimables = useReadContracts({
    contracts: basket.map((a) => ({ address: contracts.vault!, abi: vaultAbi, functionName: "claimable" as const, args: [a, address!] as const })),
    query: { enabled: !!address && !!contracts.vault && basket.length > 0 },
  });
  const received = usePayouts(token, address);
  if (!address) return null;
  const pending = basket.map((a, i) => ({ asset: a, amount: (claimables.data?.[i]?.result as bigint | undefined) ?? 0n })).filter((c) => c.amount > 0n);
  const totals = new Map<string, bigint>();
  for (const p of received.data ?? []) if (p.delivered) totals.set(p.asset, (totals.get(p.asset) ?? 0n) + p.amount);

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <div className="font-bold">Your rewards</div>
      {totals.size === 0 && pending.length === 0 && <p className="mt-1 text-sm text-muted">Nothing yet. Hold for a full hour to qualify for the next round.</p>}
      {totals.size > 0 && (
        <ul className="mt-3 space-y-1 font-mono text-sm">
          {[...totals].map(([a, amt]) => (
            <li key={a} className="flex justify-between"><span>{symbolOf(a)}</span><span>{fmtTokens(amt)}</span></li>
          ))}
        </ul>
      )}
      {pending.length > 0 && (
        <div className="mt-4 rounded-xl bg-gold-soft p-3 text-sm">
          <div className="font-semibold">Claimable</div>
          <p className="text-xs text-muted">These payouts couldn&apos;t be delivered to this wallet, usually because of Stock Token transfer rules.</p>
          {pending.map((c) => (
            <div key={c.asset} className="mt-2 flex items-center justify-between font-mono">
              <span>{fmtTokens(c.amount)} {symbolOf(c.asset)}</span>
              <button
                className="rounded-full bg-ink px-3 py-1 font-sans text-xs font-semibold text-paper"
                onClick={async () => {
                  const to = window.prompt("Send to which address? (must be allowed to hold this asset)", address);
                  if (to && isAddress(to)) {
                    await writeContractAsync({ address: contracts.vault!, abi: vaultAbi, functionName: "claim", args: [c.asset, to] });
                    void claimables.refetch();
                  }
                }}
              >
                Claim
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface PayoutRow {
  round: bigint;
  holder: Address;
  asset: Address;
  amount: bigint;
  delivered: boolean;
  tx: `0x${string}`;
}

const LOOKBACK = 200_000n;

function usePayouts(token: Address, holder?: Address) {
  const client = usePublicClient();
  return useQuery({
    queryKey: ["payouts", token, holder],
    enabled: !!client && !!contracts.vault,
    queryFn: async (): Promise<PayoutRow[]> => {
      const latest = await client!.getBlockNumber();
      const logs = await client!.getContractEvents({
        address: contracts.vault!,
        abi: vaultAbi,
        eventName: "Payout",
        args: holder ? { pot: token, holder } : { pot: token },
        fromBlock: latest > LOOKBACK ? latest - LOOKBACK : 0n,
        toBlock: latest,
      });
      return logs
        .map((l) => ({ round: l.args.round!, holder: l.args.holder!, asset: l.args.asset!, amount: l.args.amount!, delivered: l.args.delivered!, tx: l.transactionHash }))
        .reverse();
    },
  });
}

function Payouts({ token }: { token: Address }) {
  const { data, isLoading, error } = usePayouts(token);
  const { symbolOf } = useAssets();
  const rows = (data ?? []).filter((r) => r.asset !== ETH_ASSET || r.amount > 0n).slice(0, 25);
  return (
    <div className="rounded-2xl border border-line bg-card p-6">
      <div className="flex items-baseline justify-between">
        <div className="font-bold">Recent payouts</div>
        <span className="text-xs text-muted">every send is an on-chain event</span>
      </div>
      {isLoading && <div className="mt-4 h-20 animate-pulse rounded-xl bg-paper" />}
      {error && <p className="mt-3 text-sm text-down">Couldn&apos;t load payout events.</p>}
      {!isLoading && rows.length === 0 && !error && <p className="mt-3 text-sm text-muted">No rounds yet. The first round runs once holders have held for an hour.</p>}
      {rows.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr><th className="pb-2 font-medium">Round</th><th className="pb-2 font-medium">Holder</th><th className="pb-2 font-medium">Asset</th><th className="pb-2 text-right font-medium">Amount</th><th className="pb-2 text-right font-medium">Status</th></tr>
            </thead>
            <tbody className="font-mono">
              {rows.map((r, i) => {
                const link = explorerLink("tx", r.tx);
                return (
                  <tr key={`${r.tx}-${i}`} className="border-t border-line">
                    <td className="py-2">#{String(r.round)}</td>
                    <td className="py-2">{short(r.holder)}</td>
                    <td className="py-2">{symbolOf(r.asset)}</td>
                    <td className="py-2 text-right">{fmtTokens(r.amount)}</td>
                    <td className="py-2 text-right">
                      {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="underline decoration-line">{r.delivered ? "sent" : "claimable"}</a> : r.delivered ? "sent" : "claimable"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ProjectFacts({ token, treasury, vesting, creator, createdAt }: { token: Address; treasury: Address; vesting: Address; creator: Address; createdAt: bigint }) {
  const hasVesting = vesting !== "0x0000000000000000000000000000000000000000";
  const v = useReadContracts({
    contracts: [
      { address: token, abi: tokenAbi, functionName: "balanceOf", args: [vesting] },
      { address: vesting, abi: [{ type: "function", name: "end", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }, { type: "function", name: "cliff", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }] as const, functionName: "cliff" },
      { address: vesting, abi: [{ type: "function", name: "end", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }] as const, functionName: "end" },
    ],
    query: { enabled: hasVesting },
  });
  const date = (s?: bigint) => (s ? new Date(Number(s) * 1000).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "—");
  const a = (x: Address) => {
    const link = explorerLink("address", x);
    return link ? <a href={link} target="_blank" rel="noopener noreferrer" className="underline decoration-line">{short(x)}</a> : short(x);
  };
  return (
    <div className="rounded-2xl border border-line bg-card p-6">
      <div className="font-bold">On-chain facts</div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <Fact k="Token">{a(token)}</Fact>
        <Fact k="Launched">{date(createdAt)} by {a(creator)}</Fact>
        <Fact k="Treasury">{a(treasury)}</Fact>
        <Fact k="Team vesting">
          {hasVesting ? (
            <>
              {fmtTokens(v.data?.[0]?.result as bigint | undefined)} locked · cliff {date(v.data?.[1]?.result as bigint | undefined)} · fully vested {date(v.data?.[2]?.result as bigint | undefined)}
            </>
          ) : (
            "No team allocation"
          )}
        </Fact>
      </dl>
    </div>
  );
}

function Fact({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="mt-0.5 font-mono">{children}</dd>
    </div>
  );
}
