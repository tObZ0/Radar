"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUnits, parseUnits, zeroAddress, type Address, type PublicClient } from "viem";
import { Layers, Rocket, Coins, Repeat } from "lucide-react";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Segmented, Skeleton, Stat, TokenMark } from "@/components/ui";
import { GateButton } from "@/components/wallet";
import { communityIndexAbi } from "@/lib/abi";
import { COMMUNITY_INDEX, erc20Abi } from "@/lib/contracts";
import { LAUNCH_CHAIN } from "@/lib/chains";
import { useLiveLaunches } from "@/lib/live";
import { useTx } from "@/lib/tx";
import { fmt, short } from "@/lib/format";

type Holding = { token: Address; symbol: string; decimals: number; balance: bigint };

function useIndexState() {
  const client = usePublicClient({ chainId: LAUNCH_CHAIN.id });
  const { address } = useAccount();
  const launches = useLiveLaunches();
  return useQuery({
    queryKey: ["elysium-index", address, launches.data?.length],
    enabled: Boolean(client && COMMUNITY_INDEX),
    refetchInterval: 20_000,
    queryFn: async () => {
      const c = client as PublicClient;
      const r = <T,>(address: Address, abi: any, functionName: string, args: unknown[] = []) =>
        c.readContract({ address, abi, functionName, args }) as Promise<T>;
      const [total, tokens, mine] = await Promise.all([
        r<bigint>(COMMUNITY_INDEX!, communityIndexAbi, "totalShares"),
        r<Address[]>(COMMUNITY_INDEX!, communityIndexAbi, "holdingsList"),
        address ? r<bigint>(COMMUNITY_INDEX!, communityIndexAbi, "sharesOf", [address]) : Promise.resolve(0n),
      ]);
      const holdings: Holding[] = await Promise.all(tokens.map(async (t) => {
        const [symbol, decimals, balance] = await Promise.all([r<string>(t, erc20Abi, "symbol"), r<number>(t, erc20Abi, "decimals"), r<bigint>(t, erc20Abi, "balanceOf", [COMMUNITY_INDEX!])]);
        return { token: t, symbol, decimals, balance };
      }));
      const sales = (launches.data ?? []).filter((p) => p.saleAddress);
      const claims = address
        ? (await Promise.all(sales.map(async (p) => ({ p, shares: await r<bigint>(COMMUNITY_INDEX!, communityIndexAbi, "claimableShares", [p.saleAddress, address]) })))).filter((x) => x.shares > 0n)
        : [];
      return { total, mine, holdings, claims, indexed: sales.filter((p) => p.index?.eligible).length };
    },
  });
}

export default function ElysiumIndexPage() {
  const q = useIndexState();
  const qc = useQueryClient();
  const { writeContractAsync } = useWriteContract();
  const { run, busy } = useTx();
  const [pct, setPct] = useState<"25" | "50" | "100">("100");
  const [custom, setCustom] = useState("");
  const d = q.data;

  const redeemAmount = useMemo(() => {
    if (!d || d.mine === 0n) return 0n;
    if (custom) { try { return parseUnits(custom, 18); } catch { return 0n; } }
    return (d.mine * BigInt(pct)) / 100n;
  }, [d, pct, custom]);
  const ownership = d && d.total > 0n ? Number((d.mine * 1_000_000n) / d.total) / 10_000 : 0;
  const refresh = () => qc.invalidateQueries({ queryKey: ["elysium-index"] });

  const claim = async () => {
    if (!d?.claims.length) return;
    const rc = await run("Claim Index shares", () => writeContractAsync({ address: COMMUNITY_INDEX!, abi: communityIndexAbi, functionName: "claimShares", args: [d.claims.map((c) => c.p.saleAddress!)], chainId: LAUNCH_CHAIN.id }));
    if (rc) refresh();
  };
  const redeem = async () => {
    if (!d || redeemAmount === 0n) return;
    const sorted = d.holdings.filter((h) => h.balance > 0n).map((h) => h.token).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
    const rc = await run("Redeem Index shares", () => writeContractAsync({ address: COMMUNITY_INDEX!, abi: communityIndexAbi, functionName: "redeem", args: [redeemAmount, sorted], chainId: LAUNCH_CHAIN.id }));
    if (rc) { setCustom(""); refresh(); }
  };

  return (
    <div className="space-y-8 py-10">
      <section className="grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-end">
        <div>
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted"><Layers className="size-3.5 text-lime" />Community owned</div>
          <h1 className="text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">Elysium Index</h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">Back one launch, own a piece of all of them. Every launch on Aetherpad sends a slice of its token supply into a community vault. Backers of Index launches earn shares, redeemable at any time for their slice of every token inside.</p>
        </div>
        <Card className="grid grid-cols-2 gap-5 p-5">
          <Stat label="Launches indexed" value={d ? d.indexed : "—"} />
          <Stat label="Tokens in vault" value={d ? d.holdings.filter((h) => h.balance > 0n).length : "—"} />
          <Stat label="Total shares" value={d ? fmt(Number(formatUnits(d.total, 18))) : "—"} />
          <Stat label="Your ownership" value={d ? `${ownership.toFixed(ownership < 1 ? 3 : 2)}%` : "—"} />
        </Card>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        {[
          [Rocket, "1% of every launch", "When a sale finalizes, 1% of the token's supply moves into the Index vault on-chain."],
          [Coins, "Backers earn shares", "Each Index launch adds 1,000 shares, split between its backers by how much each contributed."],
          [Repeat, "Redeem anytime", "Burn shares for your pro-rata slice of every token in the vault, including launches you never backed."],
        ].map(([Icon, t, b]) => {
          const I = Icon as typeof Rocket;
          return (
            <Card key={t as string} className="p-5">
              <I className="size-4 text-lime" />
              <div className="mt-3 font-medium">{t as string}</div>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{b as string}</p>
            </Card>
          );
        })}
      </section>

      {!COMMUNITY_INDEX ? (
        <Card><Empty icon={<Layers className="size-5" />} title="The Elysium Index is not live on this network yet" body="Once the Index vault is deployed, every new launch will contribute to it automatically." /></Card>
      ) : q.isLoading ? <Skeleton className="h-64 rounded-xl" /> : q.isError ? (
        <Card className="p-5 text-sm text-danger">Could not read the Index vault from {LAUNCH_CHAIN.name}.</Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <Card className="overflow-hidden">
            <CardHeader title="Vault holdings" sub={<>Live balances of <span className="num">{short(COMMUNITY_INDEX)}</span></>} />
            {!d || d.holdings.length === 0 ? (
              <Empty icon={<Layers className="size-5" />} title="The vault is empty for now" body="The first Index launch to finalize will deposit 1% of its supply here." action={<Link href="/create"><Button variant="primary">Create Launch</Button></Link>} />
            ) : (
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.08em] text-faint">
                    <th className="px-5 py-3 font-medium">Token</th><th className="px-5 py-3 text-right font-medium">In vault</th><th className="px-5 py-3 text-right font-medium">Your slice</th>
                  </tr></thead>
                  <tbody>
                    {d.holdings.map((h) => (
                      <tr key={h.token} className="border-b border-line/70 last:border-0">
                        <td className="px-5 py-3"><div className="flex items-center gap-3"><TokenMark symbol={h.symbol} hue={parseInt(h.token.slice(2, 6), 16) % 360} size={28} /><div><div>{h.symbol}</div><div className="num text-xs text-faint">{short(h.token)}</div></div></div></td>
                        <td className="num px-5 py-3 text-right">{fmt(Number(formatUnits(h.balance, h.decimals)))}</td>
                        <td className="num px-5 py-3 text-right text-lime">{d.total > 0n ? fmt(Number(formatUnits((h.balance * d.mine) / d.total, h.decimals))) : "0"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="space-y-5">
            <Card className="p-5">
              <div className="text-sm font-medium">Claim shares</div>
              <p className="mt-1 text-xs text-muted">Shares from Index launches you backed. Unclaimed shares keep their value; claim whenever you like.</p>
              <div className="mt-4">
                <GateButton>
                  {d && d.claims.length > 0 ? (
                    <div className="space-y-2">
                      {d.claims.map((c) => (
                        <div key={c.p.id} className="num flex justify-between rounded-lg border border-line px-3 py-2 text-xs"><span>{c.p.name}</span><span className="text-lime">+{fmt(Number(formatUnits(c.shares, 18)))} shares</span></div>
                      ))}
                      <Button variant="primary" size="lg" className="w-full" loading={busy} onClick={claim}>Claim {fmt(Number(formatUnits(d.claims.reduce((a, c) => a + c.shares, 0n), 18)))} shares</Button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-sm text-muted">Nothing to claim yet. Back a launch marked <Badge tone="lime">Index</Badge> to earn shares.</p>
                      <Link href="/explore"><Button className="w-full">Find Index launches</Button></Link>
                    </div>
                  )}
                </GateButton>
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between">
                <div className="text-sm font-medium">Redeem</div>
                <span className="num text-xs text-muted">You hold {d ? fmt(Number(formatUnits(d.mine, 18))) : 0} shares</span>
              </div>
              <div className="mt-4 space-y-3">
                <Segmented value={pct} onChange={(v) => { setPct(v); setCustom(""); }} options={[{ value: "25", label: "25%" }, { value: "50", label: "50%" }, { value: "100", label: "Max" }]} />
                <Field label="Shares" hint="Burns shares for your slice of every token in the vault.">
                  <Input inputMode="decimal" placeholder={d ? formatUnits(redeemAmount, 18) : "0"} value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ""))} />
                </Field>
                <GateButton>
                  <Button variant="primary" size="lg" className="w-full" disabled={!d || redeemAmount === 0n || redeemAmount > d.mine || !d.holdings.some((h) => h.balance > 0n)} loading={busy} onClick={redeem}>Redeem</Button>
                </GateButton>
              </div>
            </Card>
          </div>
        </div>
      )}

      <p className="text-xs leading-relaxed text-faint">
        Index eligibility is curated so self-funded launches cannot mint shares against the vault. Shares are non-transferable. Vault tokens are launch tokens and can lose value. The Index contract is part of the unaudited launchpad contract suite. Nothing here is investment advice.
      </p>
    </div>
  );
}
