"use client";
import { useState } from "react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUnits, isAddress, parseUnits, zeroAddress, type Address, type PublicClient } from "viem";
import { ShieldCheck, ShieldAlert, Pause, Play, Layers, Coins, Ban, ExternalLink } from "lucide-react";
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, Skeleton } from "@/components/ui";
import { GateButton } from "@/components/wallet";
import { assetRegistryAbi, communityIndexAbi, launchFactoryAbi, launchSaleAbi } from "@/lib/abi";
import { ASSET_REGISTRY, COMMUNITY_INDEX, LAUNCH_FACTORY, erc20Abi } from "@/lib/contracts";
import { LAUNCH_CHAIN, explorerAddr } from "@/lib/chains";
import { QUOTE_ASSETS, addressOf } from "@/lib/assets";
import { useLiveLaunches } from "@/lib/live";
import { useTx } from "@/lib/tx";
import { cn, fmt, short } from "@/lib/format";
import type { Project } from "@/lib/types";

const DEFAULT_INDEX_SHARES = "1000";
const lc = (a?: string) => (a ?? "").toLowerCase();

type SaleAdmin = { paused: boolean; finalized: boolean; cancelled: boolean; feeOwed: bigint; index: Address; eligible: bigint };
type Asset = { token: Address; enabled: boolean; decimals: number; symbol: string; cap: bigint };

function useAdminState() {
  const client = usePublicClient({ chainId: LAUNCH_CHAIN.id });
  const launches = useLiveLaunches();
  const q = useQuery({
    queryKey: ["admin", LAUNCH_FACTORY, launches.data?.length],
    enabled: Boolean(client && LAUNCH_FACTORY),
    refetchInterval: 20_000,
    queryFn: async () => {
      const c = client as PublicClient;
      const r = <T,>(address: Address, abi: any, functionName: string, args: unknown[] = []) =>
        c.readContract({ address, abi, functionName, args }) as Promise<T>;
      const F = LAUNCH_FACTORY!;
      const [owner, paused, router, feeRecipient, feeBps, creationFee, indexBps, index, registry] = await Promise.all([
        r<Address>(F, launchFactoryAbi, "owner"), r<boolean>(F, launchFactoryAbi, "paused"),
        r<Address>(F, launchFactoryAbi, "router"), r<Address>(F, launchFactoryAbi, "feeRecipient"),
        r<number>(F, launchFactoryAbi, "feeBps"), r<bigint>(F, launchFactoryAbi, "creationFee"),
        r<number>(F, launchFactoryAbi, "indexBps"), r<Address>(F, launchFactoryAbi, "index"),
        r<Address>(F, launchFactoryAbi, "registry"),
      ]);
      const indexOwner = index !== zeroAddress ? await r<Address>(index, communityIndexAbi, "owner") : undefined;
      const registryOwner = await r<Address>(registry, assetRegistryAbi, "owner");
      const list = await r<Address[]>(registry, assetRegistryAbi, "allAssets");
      const assets: Asset[] = await Promise.all(list.map(async (token) => {
        const [a, cap] = await Promise.all([
          r<readonly [boolean, number, string]>(registry, assetRegistryAbi, "assets", [token]),
          r<bigint>(F, launchFactoryAbi, "maxHardCap", [token]),
        ]);
        return { token, enabled: a[0], decimals: Number(a[1]), symbol: a[2], cap };
      }));
      const sales: Record<string, SaleAdmin> = {};
      await Promise.all((launches.data ?? []).filter((p) => p.saleAddress).map(async (p) => {
        const s = p.saleAddress!;
        const [sp, fin, can, fee, idx] = await Promise.all([
          r<boolean>(s, launchSaleAbi, "paused"), r<boolean>(s, launchSaleAbi, "finalized"),
          r<boolean>(s, launchSaleAbi, "cancelled"), r<bigint>(s, launchSaleAbi, "feeOwed"),
          r<Address>(s, launchSaleAbi, "index"),
        ]);
        const eligible = idx !== zeroAddress ? await r<bigint>(idx, communityIndexAbi, "eligibleShares", [s]) : 0n;
        sales[lc(s)] = { paused: sp, finalized: fin, cancelled: can, feeOwed: fee, index: idx, eligible };
      }));
      return { owner, paused, router, feeRecipient, feeBps, creationFee, indexBps, index, registry, indexOwner, registryOwner, assets, sales };
    },
  });
  return { ...q, launches };
}

export default function AdminPage() {
  const { address } = useAccount();
  const { data, isLoading, error, launches } = useAdminState();

  if (!LAUNCH_FACTORY) return <div className="py-16"><Empty title="Contracts not configured" body="Set NEXT_PUBLIC_LAUNCH_FACTORY to use the admin panel." /></div>;

  const isOwner = Boolean(address && data && lc(address) === lc(data.owner));
  const projects = (launches.data ?? []).filter((p) => p.saleAddress);

  return (
    <div className="space-y-6 py-10">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.02em]">Admin</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">Owner controls for the launchpad contracts. Every action is an on-chain transaction from the owner wallet; contracts reject it from anyone else.</p>
        </div>
        {data && (isOwner
          ? <Badge tone="lime" dot><ShieldCheck className="size-3.5" />Connected as owner</Badge>
          : <Badge tone="warn"><ShieldAlert className="size-3.5" />{address ? "Read-only: not the owner wallet" : "Read-only: connect the owner wallet"}</Badge>)}
      </section>

      {error && <Card className="border-danger/30 p-4 text-sm text-danger">Could not read contracts: {String((error as Error).message)}</Card>}
      {isLoading || !data ? <Skeleton className="h-96 rounded-xl" /> : (
        <>
          {!address && <Card className="flex items-center justify-between gap-4 p-4"><span className="text-sm text-muted">Connect the owner wallet {short(data.owner)} to make changes.</span><GateButton size="md"><span /></GateButton></Card>}
          <PlatformCard d={data} isOwner={isOwner} />
          <LaunchesCard projects={projects} sales={data.sales} isOwner={isOwner} indexAddr={data.index} feeRecipient={data.feeRecipient} />
          <div className="grid gap-6 lg:grid-cols-2">
            <SettingsCard d={data} isOwner={isOwner} />
            <AssetsCard assets={data.assets} registry={data.registry} isOwner={isOwner && lc(address) === lc(data.registryOwner)} />
          </div>
        </>
      )}
    </div>
  );
}

type State = NonNullable<ReturnType<typeof useAdminState>["data"]>;

function useRefresh() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ["admin"] }); qc.invalidateQueries({ queryKey: ["live-launches"] }); qc.invalidateQueries({ queryKey: ["elysium-index"] }); };
}

function Owned({ label, addr, owner }: { label: string; addr?: Address; owner?: Address }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface-2/50 p-3">
      <div className="text-[11px] uppercase tracking-[0.08em] text-faint">{label}</div>
      {addr ? <a href={explorerAddr(addr)} target="_blank" rel="noreferrer" className="num mt-1 flex items-center gap-1 text-sm hover:text-lime">{short(addr)}<ExternalLink className="size-3" /></a> : <div className="mt-1 text-sm text-muted">not set</div>}
      {owner && <div className="mt-1 text-xs text-muted">owner {short(owner)}</div>}
    </div>
  );
}

function PlatformCard({ d, isOwner }: { d: State; isOwner: boolean }) {
  const { writeContractAsync } = useWriteContract();
  const { run, busy } = useTx();
  const refresh = useRefresh();
  const [confirm, setConfirm] = useState(false);
  const toggle = async () => {
    setConfirm(false);
    const rc = await run(d.paused ? "Resume new launches" : "Pause new launches", () =>
      writeContractAsync({ address: LAUNCH_FACTORY!, abi: launchFactoryAbi, functionName: d.paused ? "unpause" : "pause", chainId: LAUNCH_CHAIN.id }));
    if (rc) refresh();
  };
  return (
    <Card>
      <CardHeader title="Platform" sub="Emergency switch and contract ownership"
        right={d.paused ? <Badge tone="danger" dot>New launches paused</Badge> : <Badge tone="lime" dot>Accepting launches</Badge>} />
      <div className="grid gap-5 p-5 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-3">
          <p className="text-sm text-muted">{d.paused
            ? "Nobody can create a new launch. Existing sales keep running; pause them individually below if needed."
            : "Pausing stops new launches immediately. Existing sales are not affected; pause those individually below."}</p>
          <GateButton size="md">
            <Button variant={d.paused ? "primary" : "danger"} disabled={!isOwner} loading={busy} onClick={() => setConfirm(true)}>
              {d.paused ? <><Play className="size-4" />Resume launches</> : <><Pause className="size-4" />Pause all new launches</>}
            </Button>
          </GateButton>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Owned label="Launch factory" addr={LAUNCH_FACTORY} owner={d.owner} />
          <Owned label="Elysium Index" addr={d.index !== zeroAddress ? d.index : undefined} owner={d.indexOwner} />
          <Owned label="Asset registry" addr={d.registry} owner={d.registryOwner} />
        </div>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={d.paused ? "Resume new launches?" : "Pause all new launches?"}>
        <p className="text-sm text-muted">{d.paused ? "Anyone will be able to create launches again." : "No one will be able to create a launch until you resume. Running sales continue."}</p>
        <div className="mt-5 flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirm(false)}>Back</Button><Button variant={d.paused ? "primary" : "danger"} onClick={toggle}>Confirm</Button></div>
      </Modal>
    </Card>
  );
}

const statusTone = (s: Project["status"]) => (s === "live" ? "lime" : s === "upcoming" ? "info" : s === "completed" ? "muted" : s === "failed" || s === "cancelled" ? "danger" : "warn") as any;

function LaunchesCard({ projects, sales, isOwner, indexAddr, feeRecipient }: { projects: Project[]; sales: Record<string, SaleAdmin>; isOwner: boolean; indexAddr: Address; feeRecipient: Address }) {
  return (
    <Card>
      <CardHeader title="Launches" sub={`${projects.length} sale${projects.length === 1 ? "" : "s"} from this factory · fees go to ${short(feeRecipient)}`} />
      {projects.length === 0 ? (
        <div className="p-8"><Empty icon={<Layers className="size-5" />} title="No launches yet" body="Launches created on the site will appear here with Index, pause, fee and cancel controls." /></div>
      ) : (
        <div className="divide-y divide-line">
          {projects.map((p) => <LaunchRow key={p.saleAddress} p={p} s={sales[lc(p.saleAddress)]} isOwner={isOwner} indexAddr={indexAddr} />)}
        </div>
      )}
    </Card>
  );
}

function LaunchRow({ p, s, isOwner, indexAddr }: { p: Project; s?: SaleAdmin; isOwner: boolean; indexAddr: Address }) {
  const { writeContractAsync } = useWriteContract();
  const { run, busy } = useTx();
  const refresh = useRefresh();
  const [shares, setShares] = useState(DEFAULT_INDEX_SHARES);
  const [cancelOpen, setCancelOpen] = useState(false);
  if (!s) return <div className="p-5"><Skeleton className="h-12" /></div>;
  const sale = p.saleAddress!;
  const open = !s.finalized && !s.cancelled;
  const hasIndexSlice = s.index !== zeroAddress && lc(s.index) === lc(indexAddr);
  const tx = async (label: string, send: () => Promise<`0x${string}`>) => { const rc = await run(label, send); if (rc) refresh(); };

  let sharesWei: bigint | undefined;
  try { sharesWei = shares ? parseUnits(shares, 18) : undefined; } catch { sharesWei = undefined; }
  const sharesOk = sharesWei !== undefined && sharesWei <= parseUnits("1000000", 18);

  return (
    <div className="grid gap-4 p-5 xl:grid-cols-[1.1fr_2fr]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/launch/${p.id}`} className="font-medium hover:text-lime">{p.name}</a>
          <span className="text-sm text-muted">{p.symbol}</span>
          <Badge tone={statusTone(p.status)}>{p.status}</Badge>
          {s.paused && <Badge tone="danger" dot>paused</Badge>}
          {s.eligible > 0n && <Badge tone="lime"><Layers className="size-3" />Index · {fmt(Number(formatUnits(s.eligible, 18)), 0)} shares</Badge>}
        </div>
        <div className="num mt-1 text-xs text-muted">
          {fmt(p.raised)} / {fmt(p.hardCap)} {p.quote} · {p.contributors} backers · <a href={explorerAddr(sale)} target="_blank" rel="noreferrer" className="hover:text-fg">{short(sale)}</a>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {hasIndexSlice && open && (
          <div className="flex items-end gap-2">
            <Field label={s.eligible > 0n ? "Index shares (update)" : "Index shares"} className="w-36">
              <Input value={shares} onChange={(e) => setShares(e.target.value.replace(/[^0-9.]/g, ""))} invalid={!sharesOk} inputMode="decimal" />
            </Field>
            <Button size="md" variant="primary" disabled={!isOwner || !sharesOk} loading={busy}
              onClick={() => tx(`Index shares for ${p.symbol}`, () => writeContractAsync({ address: indexAddr, abi: communityIndexAbi, functionName: "setEligible", args: [sale, sharesWei!], chainId: LAUNCH_CHAIN.id }))}>
              <Layers className="size-4" />{s.eligible > 0n ? "Update" : "Add to Index"}
            </Button>
            {s.eligible > 0n && (
              <Button size="md" variant="ghost" disabled={!isOwner} loading={busy}
                onClick={() => tx(`Remove ${p.symbol} from Index`, () => writeContractAsync({ address: indexAddr, abi: communityIndexAbi, functionName: "setEligible", args: [sale, 0n], chainId: LAUNCH_CHAIN.id }))}>
                Remove
              </Button>
            )}
          </div>
        )}
        {!hasIndexSlice && open && <span className="self-center text-xs text-faint">No Index slice on this sale</span>}
        {open && (
          <Button size="md" variant="secondary" disabled={!isOwner} loading={busy}
            onClick={() => tx(`${s.paused ? "Resume" : "Pause"} ${p.symbol} sale`, () => writeContractAsync({ address: sale, abi: launchSaleAbi, functionName: "setPaused", args: [!s.paused], chainId: LAUNCH_CHAIN.id }))}>
            {s.paused ? <><Play className="size-4" />Resume</> : <><Pause className="size-4" />Pause</>}
          </Button>
        )}
        {s.feeOwed > 0n && (
          <Button size="md" variant="secondary" loading={busy}
            onClick={() => tx(`Collect ${p.symbol} sale fee`, () => writeContractAsync({ address: sale, abi: launchSaleAbi, functionName: "withdrawFee", chainId: LAUNCH_CHAIN.id }))}>
            <Coins className="size-4" />Collect {fmt(Number(formatUnits(s.feeOwed, p.quoteDecimals)), 4)} {p.quote}
          </Button>
        )}
        {open && (
          <Button size="md" variant="ghost" className="text-danger" disabled={!isOwner} onClick={() => setCancelOpen(true)}>
            <Ban className="size-4" />Cancel sale
          </Button>
        )}
      </div>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title={`Cancel ${p.name}?`}>
        <p className="text-sm text-muted">This cannot be undone. The sale closes, unsold tokens return to the creator, and every backer can refund their full contribution. Use this only for scams or broken launches; to stop it temporarily, use Pause instead.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCancelOpen(false)}>Back</Button>
          <Button variant="danger" onClick={() => { setCancelOpen(false); tx(`Cancel ${p.symbol} sale`, () => writeContractAsync({ address: sale, abi: launchSaleAbi, functionName: "cancel", chainId: LAUNCH_CHAIN.id })); }}>Cancel sale</Button>
        </div>
      </Modal>
    </div>
  );
}

function SettingsCard({ d, isOwner }: { d: State; isOwner: boolean }) {
  const { writeContractAsync } = useWriteContract();
  const { run, busy } = useTx();
  const refresh = useRefresh();
  const [fee, setFee] = useState(String(d.feeBps / 100));
  const [idx, setIdx] = useState(String(d.indexBps / 100));
  const [caps, setCaps] = useState<Record<string, string>>({});
  const feeBps = Math.round(Number(fee) * 100), idxBps = Math.round(Number(idx) * 100);
  const feeOk = fee !== "" && Number.isFinite(feeBps) && feeBps >= 0 && feeBps <= 500;
  const idxOk = idx !== "" && Number.isFinite(idxBps) && idxBps >= 0 && idxBps <= 500;
  const tx = async (label: string, send: () => Promise<`0x${string}`>) => { const rc = await run(label, send); if (rc) refresh(); };

  return (
    <Card>
      <CardHeader title="Settings" sub="Apply to new launches only. Existing sales keep the terms they started with." />
      <div className="space-y-5 p-5">
        <div className="flex items-end gap-2">
          <Field label="Platform fee (%)" hint={`Now ${d.feeBps / 100}% of each successful raise · max 5%`} className="flex-1">
            <Input value={fee} onChange={(e) => setFee(e.target.value.replace(/[^0-9.]/g, ""))} invalid={!feeOk} suffix="%" />
          </Field>
          <Button size="md" variant="secondary" disabled={!isOwner || !feeOk || feeBps === d.feeBps} loading={busy}
            onClick={() => tx(`Set fee to ${feeBps / 100}%`, () => writeContractAsync({ address: LAUNCH_FACTORY!, abi: launchFactoryAbi, functionName: "setConfig", args: [d.router, d.feeRecipient, feeBps, d.creationFee], chainId: LAUNCH_CHAIN.id }))}>Save</Button>
        </div>

        <div className="flex items-end gap-2">
          <Field label="Elysium Index slice (%)" hint={`Now ${d.indexBps / 100}% of each launch's supply · max 5% · 0 turns it off`} className="flex-1">
            <Input value={idx} onChange={(e) => setIdx(e.target.value.replace(/[^0-9.]/g, ""))} invalid={!idxOk} suffix="%" />
          </Field>
          <Button size="md" variant="secondary" disabled={!isOwner || !idxOk || idxBps === d.indexBps || d.index === zeroAddress} loading={busy}
            onClick={() => tx(`Set Index slice to ${idxBps / 100}%`, () => writeContractAsync({ address: LAUNCH_FACTORY!, abi: launchFactoryAbi, functionName: "setIndex", args: [d.index, idxBps], chainId: LAUNCH_CHAIN.id }))}>Save</Button>
        </div>

        <div>
          <div className="mb-2 text-sm font-medium">Max hard cap per sale</div>
          <div className="space-y-2">
            {d.assets.filter((a) => a.enabled).map((a) => {
              const cur = formatUnits(a.cap, a.decimals);
              const v = caps[a.token] ?? cur;
              let wei: bigint | undefined; try { wei = v === "" ? undefined : parseUnits(v, a.decimals); } catch { wei = undefined; }
              return (
                <div key={a.token} className="flex items-center gap-2">
                  <span className="w-14 text-sm text-muted">{a.symbol}</span>
                  <Input className="flex-1" value={v} invalid={wei === undefined} inputMode="decimal"
                    onChange={(e) => setCaps({ ...caps, [a.token]: e.target.value.replace(/[^0-9.]/g, "") })} />
                  <Button size="md" variant="secondary" disabled={!isOwner || wei === undefined || wei === a.cap} loading={busy}
                    onClick={() => tx(`Set ${a.symbol} cap to ${v}`, () => writeContractAsync({ address: LAUNCH_FACTORY!, abi: launchFactoryAbi, functionName: "setMaxHardCap", args: [a.token, wei!], chainId: LAUNCH_CHAIN.id }))}>Save</Button>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-faint">0 means no limit. Keep limits while the contracts are unaudited.</p>
        </div>
      </div>
    </Card>
  );
}

function AssetsCard({ assets, registry, isOwner }: { assets: Asset[]; registry: Address; isOwner: boolean }) {
  const client = usePublicClient({ chainId: LAUNCH_CHAIN.id });
  const { writeContractAsync } = useWriteContract();
  const { run, busy } = useTx();
  const refresh = useRefresh();
  const [addr, setAddr] = useState("");
  const [meta, setMeta] = useState<{ symbol: string; decimals: number } | null>(null);
  const [lookupErr, setLookupErr] = useState("");
  const known = new Set(QUOTE_ASSETS.map((a) => lc(addressOf(a))).filter(Boolean));
  const tx = async (label: string, send: () => Promise<`0x${string}`>) => { const rc = await run(label, send); if (rc) refresh(); };

  const lookup = async (v: string) => {
    setAddr(v); setMeta(null); setLookupErr("");
    if (!isAddress(v) || !client) return;
    try {
      const [symbol, decimals] = await Promise.all([
        client.readContract({ address: v, abi: erc20Abi, functionName: "symbol" }),
        client.readContract({ address: v, abi: erc20Abi, functionName: "decimals" }),
      ]);
      setMeta({ symbol, decimals: Number(decimals) });
    } catch { setLookupErr("Not an ERC-20 token on " + LAUNCH_CHAIN.name); }
  };

  return (
    <Card>
      <CardHeader title="Quote assets" sub="Tokens creators can raise in" />
      <div className="divide-y divide-line">
        {assets.map((a) => (
          <div key={a.token} className="flex items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-medium">{a.symbol}<Badge tone={a.enabled ? "lime" : "muted"}>{a.enabled ? "enabled" : "disabled"}</Badge></div>
              <div className="num text-xs text-muted">{a.token === zeroAddress ? "native" : short(a.token)} · {a.decimals} decimals</div>
            </div>
            <Button size="sm" variant={a.enabled ? "ghost" : "secondary"} disabled={!isOwner} loading={busy}
              onClick={() => tx(`${a.enabled ? "Disable" : "Enable"} ${a.symbol}`, () => writeContractAsync({ address: registry, abi: assetRegistryAbi, functionName: "setAsset", args: [a.token, !a.enabled, a.decimals, a.symbol], chainId: LAUNCH_CHAIN.id }))}>
              {a.enabled ? "Disable" : "Enable"}
            </Button>
          </div>
        ))}
      </div>
      <div className="space-y-3 border-t border-line p-5">
        <Field label="Add a token" hint={meta ? `${meta.symbol} · ${meta.decimals} decimals` : lookupErr || "Paste the token's address on Elysium"} error={lookupErr || undefined}>
          <Input value={addr} onChange={(e) => lookup(e.target.value.trim())} placeholder="0x…" invalid={Boolean(addr) && !isAddress(addr)} />
        </Field>
        {meta && !known.has(lc(addr)) && <p className="text-xs text-warn">Verify this is the canonical token, not a look-alike. It will be accepted on-chain, but the create form only lists tokens in the site's verified asset list, so it also needs adding there.</p>}
        <Button size="md" variant="secondary" disabled={!isOwner || !meta} loading={busy}
          onClick={() => tx(`Enable ${meta!.symbol}`, () => writeContractAsync({ address: registry, abi: assetRegistryAbi, functionName: "setAsset", args: [addr as Address, true, meta!.decimals, meta!.symbol], chainId: LAUNCH_CHAIN.id }))}>
          Enable token
        </Button>
        <p className="text-xs text-faint">Fee-on-transfer and rebasing tokens are rejected by sales. After enabling, set its max hard cap in Settings; until then it has no limit.</p>
      </div>
    </Card>
  );
}
