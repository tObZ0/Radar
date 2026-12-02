"use client";
import { useBlockNumber, useChainId } from "wagmi";
import { Badge, Card, CardHeader, TokenMark } from "@/components/ui";
import { QUOTE_ASSETS } from "@/lib/assets";
import { IS_MAINNET, LAUNCH_CHAIN } from "@/lib/chains";
import { ASSET_REGISTRY, AUDITED, AUDIT_REPORT_URL, LAUNCH_FACTORY, STAKING_POOLS } from "@/lib/contracts";
import { cn } from "@/lib/format";

const INTEGRATIONS = [
  { name: "Elysium RPC", kind: "Infrastructure", status: "Connected", detail: "Public Elysium RPC (mainnet 99901 / testnet 99801). Used for all reads and transaction submission." },
  { name: "Injected / WalletConnect wallets", kind: "Wallets", status: "Connected", detail: "EIP-6963 wallet discovery via wagmi; WalletConnect when a project id is configured." },
  { name: "Kinetiq (kHYPE / KNTQ)", kind: "Quote assets", status: "Connected", detail: "Canonical bridged kHYPE and KNTQ on Elysium mainnet, verified on-chain through the L2 gateway router. Usable as quote assets; no partnership implied." },
  { name: "DEX / AMM router", kind: "Liquidity", status: "Integration target", detail: "Sale contracts support any UniswapV2-compatible router and fall back to locking both liquidity legs if the pool is pre-seeded or the router fails. No V2 router on Elysium is verified yet." },
  { name: "Montra", kind: "Launch / trading venue", status: "Researching", detail: "Evaluated as a possible secondary-market venue. Not used as a backend and no partnership is implied." },
  { name: "Tokenized asset providers", kind: "RWA", status: "Researching", detail: "Requires issuer permission and jurisdiction checks before any tokenized equity exposure is enabled." },
];

export default function Learn() {
  const { data: block } = useBlockNumber({ chainId: LAUNCH_CHAIN.id });
  useChainId();
  return (
    <div className="mx-auto max-w-4xl space-y-8 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Learn</h1>
        <p className="mt-1 text-sm text-muted">How launches work, what the contracts enforce, and the status of every integration.</p>
      </div>

      <Card>
        <CardHeader title="Launch lifecycle" />
        <ol className="grid gap-px bg-line sm:grid-cols-4">
          {[
            ["Create", "LaunchFactory deploys a fixed-supply token, clones a sale, vests creator tokens and distributes treasury/community allocations — atomically."],
            ["Contribute", "Contributors send the quote asset within the window. Per-wallet limits and an optional Merkle whitelist are enforced on-chain."],
            ["Finalize", "Anyone can finalize once the soft cap is met and the sale ended (or the hard cap is hit). Fees, liquidity and creator proceeds are split; unsold tokens burn."],
            ["Claim or refund", "Buyers claim with TGE + linear vesting. If the soft cap is missed or the sale is cancelled, every contributor can refund in full."],
          ].map(([t, b], i) => (
            <li key={t} className="bg-surface p-5"><div className="num text-xs text-lime">0{i + 1}</div><div className="mt-2 text-sm font-medium">{t}</div><p className="mt-1.5 text-xs leading-relaxed text-muted">{b}</p></li>
          ))}
        </ol>
      </Card>

      <Card id="contracts">
        <CardHeader title="Smart contracts" sub={`Solidity 0.8.24 · OpenZeppelin 5 · ${AUDITED ? "independently audited" : "NOT independently audited"}`} />
        <div className="divide-y divide-line text-sm">
          {[
            ["LaunchFactory", "Token + launch factory, fee config, global pause", LAUNCH_FACTORY],
            ["LaunchSale", "EIP-1167 clone per sale: contributions, finalize, claims, refunds, guardian pause", undefined],
            ["AssetRegistry", "On-chain allow-list of quote assets", ASSET_REGISTRY],
            ["LiquidityLocker", "Time-locks LP tokens (or both liquidity legs when no DEX is verified)", undefined],
            ["TokenVesting", "Cliff + linear schedules for creator allocations", undefined],
            ["StakingPool", "Reward-rate staking; APR derived only from on-chain state", STAKING_POOLS[0]],
          ].map(([n, d, a]) => (
            <div key={n} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div><div className="font-medium">{n}</div><div className="text-xs text-muted">{d}</div></div>
              <span className="num text-xs text-faint">{a ?? "deployed per launch / not configured"}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card id="assets">
        <CardHeader title="Quote asset registry" sub="An asset becomes selectable only after deployment, liquidity, bridge and permission checks pass." />
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.08em] text-faint">
              {["Asset", "Status", "Deployment", "Liquidity", "Bridge", "Permission"].map((h) => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {QUOTE_ASSETS.map((a) => (
                <tr key={a.symbol} className="border-b border-line/70 last:border-0">
                  <td className="px-5 py-3"><div className="flex items-center gap-3"><TokenMark symbol={a.symbol} hue={a.hue} size={26} /><div><div>{a.symbol}</div><div className="text-xs text-faint">{a.source}</div>{a.addresses[99901] && a.addresses[99901] !== "0x0000000000000000000000000000000000000000" && <div className="num text-[11px] text-faint">{a.addresses[99901]}</div>}</div></div></td>
                  <td className="px-5 py-3"><Badge tone={a.status === "verified" ? "lime" : a.status === "pending" ? "warn" : "muted"}>{a.status}</Badge></td>
                  {(["deployment", "liquidity", "bridge", "permission"] as const).map((k) => (
                    <td key={k} className="px-5 py-3"><span className={cn("inline-block size-2 rounded-full", a.checks[k] ? "bg-lime" : "bg-line-strong")} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader title="Ecosystem integrations" sub="Integration targets, not partnerships. This launchpad is independent." />
        <div className="grid gap-px bg-line sm:grid-cols-2">
          {INTEGRATIONS.map((i) => (
            <div key={i.name} className="bg-surface p-5">
              <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{i.name}</span>
                <Badge tone={i.status === "Connected" ? "lime" : i.status === "Integration target" ? "info" : "muted"}>{i.status}</Badge></div>
              <div className="mt-0.5 text-xs text-faint">{i.kind}</div>
              <p className="mt-2 text-xs leading-relaxed text-muted">{i.detail}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="Network" />
        <dl className="grid grid-cols-2 gap-5 p-5 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-faint">Network</dt><dd className="mt-1">{LAUNCH_CHAIN.name}</dd></div>
          <div><dt className="text-xs text-faint">Chain ID</dt><dd className="num mt-1">{LAUNCH_CHAIN.id}</dd></div>
          <div><dt className="text-xs text-faint">Gas token</dt><dd className="mt-1">HYPE</dd></div>
          <div><dt className="text-xs text-faint">Latest block</dt><dd className="num mt-1">{block ? `#${block}` : "—"}</dd></div>
        </dl>
        <p className="border-t border-line px-5 py-3 text-xs text-faint">Elysium is Kinetiq's HyperEVM-settled network. Mainnet is chain 99901; testnet is chain 99801. The launch network is selected at deploy time via NEXT_PUBLIC_LAUNCH_NETWORK.</p>
      </Card>

      <Card id="risks" className="border-warn/20">
        <CardHeader title="Risk disclosures" />
        <ul className="list-disc space-y-1.5 py-4 pl-9 pr-5 text-sm leading-relaxed text-muted">
          <li>{AUDITED ? <>Contracts were independently audited — <a className="text-fg underline" href={AUDIT_REPORT_URL} target="_blank" rel="noreferrer">read the report</a>. Audits reduce but never eliminate risk.</> : <>The contracts have <span className="text-danger">not been independently audited</span>. They passed an internal review, automated static analysis (Slither), randomized invariant testing and a full mainnet-fork rehearsal, but undiscovered bugs could cause loss of funds. {IS_MAINNET && "Each sale\u2019s hard cap is limited by the platform during this guarded launch."}</>}</li>
          <li>Participating in token sales can result in total loss. Listings are not endorsements.</li>
          <li>Demo mode displays sample data that does not represent real projects, tokens or market activity.</li>
          <li>Bridged and tokenized assets carry issuer, custody, bridge and regulatory risk.</li>
        </ul>
      </Card>
    </div>
  );
}
