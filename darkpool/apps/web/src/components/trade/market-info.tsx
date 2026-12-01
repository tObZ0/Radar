"use client";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { useApiConfig, useDeployment, useMatcher, useProtocolParams, useTrades, TRUST_MODE } from "@/lib/hooks";
import { fmtPriceX18, short, ago } from "@/lib/format";
import { Badge, KV, Panel, PanelHeader } from "../ui";

export function MarketInfo({ className }: { className?: string }) {
  const { dep, tokens, status } = useDeployment();
  const params = useProtocolParams();
  const matcher = useMatcher();
  const trades = useTrades();
  const cfg = useApiConfig();
  const last = trades.data?.trades?.[0];
  const fee = params.data?.[0]?.status === "success" ? Number(params.data[0].result) : undefined;
  const paused = params.data?.[1]?.status === "success" ? Boolean(params.data[1].result) : undefined;
  const lastBatch = params.data?.[2]?.status === "success" ? (params.data[2].result as bigint) : undefined;
  const mode = matcher.data ? TRUST_MODE[matcher.data.mode] : undefined;
  return (
    <Panel className={className}>
      <PanelHeader title="Market" subtitle="All values from chain or indexed settlement events." right={dep ? <Badge tone={status === "LIVE-MAINNET" ? "buy" : status === "LIVE-TESTNET" ? "accent" : "warn"}>{status}</Badge> : <Badge tone="warn">not deployed</Badge>} />
      <div className="px-4 py-2">
        <KV k="Last clear" v={last ? `${fmtPriceX18(last.price_x18)} ${tokens?.quote.symbol ?? ""}` : "None yet"} />
        <KV k="Last batch" v={last ? <span>#{last.batch_id} · {ago(Number(last.ts) * 1000)}</span> : lastBatch !== undefined ? `#${lastBatch}` : "—"} />
        <KV k="Batch cadence" v={cfg.data ? `${cfg.data.batchIntervalMs / 1000}s batch` : "—"} />
        <KV k="Protocol fee" v={fee === undefined ? "—" : `${(fee / 100).toFixed(2)}% (cap 0.30%)`} />
        <KV k="Settlement" v={paused === undefined ? "—" : paused ? <span className="text-sell">Paused</span> : <span className="text-buy">Active</span>} mono={false} />
        <KV k="WHYPE" v={tokens ? short(tokens.base.address) : "—"} />
        <KV k="USDC" v={tokens ? short(tokens.quote.address) : "—"} />
        {dep?.mockTokens && <KV k="Tokens" v={<Badge tone="warn">DEV-MOCK</Badge>} mono={false} />}
      </div>
      <div className="mx-4 mb-4 rounded-lg border border-line bg-bg/60 p-3 text-xs leading-relaxed">
        <div className="mb-1 flex items-center gap-2 font-medium text-fg">
          {mode === "Attested" ? <ShieldCheck className="size-3.5 text-buy" /> : <ShieldAlert className="size-3.5 text-warn" />}
          Matcher: {mode === "None" ? "not registered" : mode ?? "—"}
        </div>
        <p className="text-muted">
          {mode === "None"
            ? "No matcher is registered on-chain yet, so orders cannot be matched. Deposits and withdrawals work."
            : mode === "Attested"
            ? "The matcher key was generated inside an attested enclave whose code measurement is recorded on-chain."
            : "The matcher runs as an isolated process. Its operator can technically read submitted orders. Settlement limits, expiry and uniform pricing are still enforced on-chain."}
        </p>
        {matcher.data && mode !== "None" && <p className="num mt-1 text-faint">signer {short(matcher.data.signer)}</p>}
      </div>
    </Panel>
  );
}
