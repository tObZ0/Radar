"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { earlyExitTypedData, launchpadAbi } from "@nocturne/sdk";
import { PageHeader, Card, CardHeader, KV, Button, Notice, Empty, ButtonLink, Input, Copy, Badge, Skeleton } from "@/components/ui";
import { RequireDeployment, RequireVault } from "@/components/gates";
import { statusBadge } from "@/components/launch-card";
import { useVault } from "@/lib/providers";
import { identityAccount } from "@/lib/identity";
import { useIdentityLaunches, useProtocolParams, type LaunchView } from "@/lib/launches";
import { publicClient } from "@/lib/client";
import { config } from "@/lib/config";
import { relayer } from "@/lib/relayer";
import { compact, dateTime, duration, hype, relative } from "@/lib/format";

export default function BondPage() {
  const params = useProtocolParams();
  return (
    <>
      <PageHeader
        eyebrow="Developer bond"
        title="Bonds & locks"
        description="Each launch's bond, LP shares and dev allocation are held by the Launchpad contract. Release is permissionless after unlock. Pulling liquidity early forfeits the bond."
      />
      <RequireDeployment>
        <Card className="mb-6">
          <CardHeader title="Protocol rules (immutable)" />
          <KV
            rows={[
              ["Minimum bond", params.data ? `${params.data.minBondBps / 100}% of the funding note` : "…"],
              ["Minimum initial liquidity", params.data ? `${params.data.minLiquidityBps / 100}% of the funding note` : "…"],
              ["Lock duration", params.data ? `${duration(params.data.minLock)} – ${duration(params.data.maxLock)}` : "…"],
              ["Max developer allocation", params.data ? `${params.data.maxDevBps / 100}% of supply, escrowed until unlock` : "…"],
              ["Slash distribution", params.data ? `${params.data.slashToHoldersBps / 100}% to token holders, pro rata, by burning tokens` : "…"],
              ["Admin keys", "None. No owner, pause or upgrade path"],
            ]}
          />
        </Card>
        <RequireVault purpose="Bond actions are authorized by your launch identity key.">
          <Inner />
        </RequireVault>
      </RequireDeployment>
    </>
  );
}

function Inner() {
  const v = useVault();
  const id = identityAccount(v.data);
  const launches = useIdentityLaunches(id?.address ?? null);
  return (
    <div className="space-y-6">
      {launches.isLoading ? <Skeleton className="h-40 rounded-2xl" /> : launches.data?.length ? launches.data.map((l) => <BondCard key={l.id.toString()} l={l} />) : (
        <Empty title="No bonds for this identity" action={<ButtonLink href="/create" variant="secondary">Create a launch</ButtonLink>}>Bonds appear here once a launch signed by your identity is confirmed.</Empty>
      )}
      <PayoutKeys />
    </div>
  );
}

function BondCard({ l }: { l: LaunchView }) {
  const v = useVault();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [confirm, setConfirm] = useState("");
  const unlocked = Date.now() / 1000 >= Number(l.unlockAt);
  const rurl = v.data?.prefs.relayerUrl;
  const lpTotal = useQuery({
    queryKey: ["lpsupply", l.pair],
    queryFn: () => publicClient.readContract({ address: l.pair, abi: [{ type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }] as const, functionName: "totalSupply" }),
  });
  const nativeBack = lpTotal.data ? (l.reserveNative * l.lpShares) / lpTotal.data : null;

  async function track(jobId: string, label: string, kind: "release" | "early-exit") {
    await v.update((d) => ({ ...d, jobs: [{ id: jobId, kind, createdAt: Date.now(), label }, ...d.jobs] }));
    for (;;) {
      await new Promise((r) => setTimeout(r, 1500));
      const j = await relayer.job(jobId, rurl);
      if (j.status === "confirmed") return;
      if (j.status === "failed") throw new Error(j.error ?? "failed");
    }
  }

  async function release() {
    setBusy("release");
    setMsg(null);
    try {
      const j = await relayer.release(l.id.toString(), rurl);
      await track(j.id, `Release ${l.symbol}`, "release");
      setMsg({ tone: "ok", text: "Released to the payout address." });
      qc.invalidateQueries();
    } catch (e) {
      setMsg({ tone: "bad", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function earlyExit() {
    setBusy("exit");
    setMsg(null);
    try {
      const identity = identityAccount(v.data)!;
      const d = config.deployment!;
      const [info, quote, nonce, block] = await Promise.all([
        relayer.info(rurl),
        relayer.quote("early-exit", rurl),
        publicClient.readContract({ address: d.launchpad, abi: launchpadAbi, functionName: "identityNonce", args: [identity.address] }) as Promise<bigint>,
        publicClient.getBlock(),
      ]);
      const m = { launchId: l.id, identityNonce: nonce, relayer: info.relayer, relayerFee: BigInt(quote.fee), deadline: block.timestamp + 1800n };
      const signature = await identity.signTypedData(earlyExitTypedData(config.chainId, d.launchpad, m));
      const j = await relayer.earlyExit({ launchId: l.id.toString(), relayerFee: quote.fee, deadline: m.deadline.toString(), signature }, rurl);
      await track(j.id, `Early exit ${l.symbol}`, "early-exit");
      setMsg({ tone: "ok", text: "Liquidity removed. The bond was slashed to holders." });
      qc.invalidateQueries();
    } catch (e) {
      setMsg({ tone: "bad", text: (e as Error).message });
    } finally {
      setBusy(null);
      setConfirm("");
    }
  }

  return (
    <Card>
      <CardHeader title={<span>{l.name} <span className="text-fg-faint">${l.symbol}</span></span>} subtitle={`Launch #${l.id} · ${dateTime(l.createdAt)}`} action={statusBadge(l)} />
      <div className="grid gap-6 lg:grid-cols-2">
        <KV
          rows={[
            ["Bond", hype(l.bondAmount, 4)],
            ["Unlock", `${dateTime(l.unlockAt)} (${relative(l.unlockAt)})`],
            ["LP shares escrowed", l.status === 1 ? compact(l.lpShares) : "—"],
            ["Dev allocation escrowed", l.status === 1 ? `${compact(l.devAllocation)} ${l.symbol}` : "—"],
            ["Payout", <Copy key="p" value={l.payout} display={`${l.payout.slice(0, 10)}…`} />],
          ]}
        />
        {l.status === 1 ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-ink-900 p-4">
              <div className="text-[13.5px] font-medium text-fg">Release</div>
              <p className="mt-1 text-[12.5px] text-fg-muted">After unlock, anyone can release. The relayer submits it for free, and everything goes to your payout address.</p>
              <Button className="mt-3" size="sm" onClick={release} loading={busy === "release"} disabled={!unlocked || !!busy}>{unlocked ? "Release bond & liquidity" : `Locked · ${relative(l.unlockAt)}`}</Button>
            </div>
            {!unlocked && (
              <div className="rounded-xl border border-bad/25 bg-bad/[0.04] p-4">
                <div className="text-[13.5px] font-medium text-fg">Early exit (penalty)</div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
                  Removes all liquidity now. You forfeit the {hype(l.bondAmount, 3)} bond to holders. The token side and your allocation are burned, and you get back only about {nativeBack !== null ? hype(nativeBack, 3) : "…"} minus the relayer fee.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <Input placeholder={`Type ${l.symbol} to confirm`} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                  <Button variant="danger" size="md" onClick={earlyExit} loading={busy === "exit"} disabled={confirm !== l.symbol || !!busy}>Exit & slash</Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <Notice tone={l.status === 3 ? "bad" : "ok"}>{l.status === 3 ? "Bond slashed to holders." : "Bond, LP and allocation were released to the payout address."}</Notice>
        )}
      </div>
      {msg && <div className="mt-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
    </Card>
  );
}

function PayoutKeys() {
  const v = useVault();
  const [show, setShow] = useState<string | null>(null);
  const payouts = v.data?.payouts ?? [];
  const balances = useQuery({
    queryKey: ["payout-balances", payouts.map((p) => p.address).join()],
    enabled: payouts.length > 0,
    queryFn: () => Promise.all(payouts.map((p) => publicClient.getBalance({ address: p.address as `0x${string}` }))),
  });
  if (!payouts.length) return null;
  return (
    <Card>
      <CardHeader title="Payout keys" subtitle="Fresh payout addresses generated by this app. Import a key into a wallet to move released funds, and move them with care: sending straight to your primary wallet re-links the launch." />
      <div className="divide-y divide-line">
        {payouts.map((p, i) => (
          <div key={p.address} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Copy value={p.address} />
              <div className="text-[12px] text-fg-faint">{p.launchName ?? "launch"} · {balances.data ? hype(balances.data[i], 4) : "…"}</div>
            </div>
            {show === p.address ? (
              <div className="max-w-full break-all rounded-md border border-warn/30 bg-ink-950 px-2 py-1 font-mono text-[11px] text-warn">{p.privateKey}</div>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setShow(p.address)}>Reveal key</Button>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2"><Badge tone="warn">Revealed keys are shown on screen. Check nobody is watching.</Badge></div>
    </Card>
  );
}
