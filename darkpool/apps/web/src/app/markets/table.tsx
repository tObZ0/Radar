"use client";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useDeployment, useStats, useTrades, useVaultTvl } from "@/lib/hooks";
import { fmtAmount, fmtPriceX18, short } from "@/lib/format";
import { Badge, Empty, Panel, PanelHeader, Table } from "@/components/ui";
import { ELYSIUM_TOKENS } from "@darkpool/chain";

export function MarketsTable() {
  const { dep, tokens, status, chainId } = useDeployment();
  const trades = useTrades();
  const stats = useStats();
  const tvl = useVaultTvl();
  const last = trades.data?.trades?.[0];
  const v = (i: number) => (tvl.data?.[i]?.status === "success" ? (tvl.data[i]!.result as bigint) : undefined);
  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader title="Listed markets" subtitle={dep ? `Network ${chainId} · ${status}` : "Connect to a network where DARKPOOL is deployed to see live market data."} />
        <Table head={["Pair", "Status", "Last clear", "Settled volume", "Vault depth (public)", "Batches", ""]}>
          <tr>
            <td className="px-4 py-3 font-medium">WHYPE / USDC</td>
            <td className="px-4 py-3">{dep ? <Badge tone={dep.mockTokens ? "warn" : "buy"}>{dep.mockTokens ? "dev-mock" : "live"}</Badge> : <Badge tone="warn">not deployed</Badge>}</td>
            <td className="num px-4 py-3">{last ? fmtPriceX18(last.price_x18) : "—"}</td>
            <td className="num px-4 py-3">{stats.data ? `${fmtAmount(BigInt(stats.data.totals.base_volume.split(".")[0] || "0"), 18, 2)} WHYPE` : "—"}</td>
            <td className="num px-4 py-3">{dep ? `${fmtAmount(v(0), 18, 2)} WHYPE · ${fmtAmount(v(1), 6, 0)} USDC` : "—"}</td>
            <td className="num px-4 py-3">{stats.data ? stats.data.totals.batches : "—"}</td>
            <td className="px-4 py-3 text-right"><Link href="/trade" className="inline-flex items-center gap-1 text-accent hover:text-accent-strong">Trade <ArrowUpRight className="size-3.5" /></Link></td>
          </tr>
        </Table>
        <p className="border-t border-line px-4 py-3 text-xs text-faint">
          Vault depth is the total deposited in the vault, which is public on-chain. It is not the resting order size: unfilled orders are private and are never aggregated or published.
        </p>
      </Panel>
      <Panel>
        <PanelHeader title="Token registry" subtitle="Canonical addresses from Kinetiq's Elysium contract list, verified on-chain." />
        <div className="grid gap-px bg-line sm:grid-cols-2">
          {[ELYSIUM_TOKENS.WHYPE, ELYSIUM_TOKENS.USDC].map((t) => (
            <div key={t.symbol} className="bg-panel p-4">
              <div className="flex items-center justify-between"><span className="font-medium">{t.symbol}</span><Badge>{t.decimals} decimals</Badge></div>
              <div className="num mt-2 break-all text-xs text-muted">{t.address}</div>
              <div className="mt-1 text-[11px] text-faint">Elysium mainnet (99901)</div>
            </div>
          ))}
        </div>
        {dep?.mockTokens && tokens && (
          <div className="border-t border-line px-4 py-3 text-xs text-warn">
            This network uses DEV-MOCK tokens: {short(tokens.base.address)} / {short(tokens.quote.address)}. They have no value.
          </div>
        )}
      </Panel>
      <Panel>
        <PanelHeader title="Planned markets" />
        <Empty title="No other markets yet">Additional pairs require canonical-address verification and a 48-hour timelocked listing. DARKPOOL does not list a market it cannot verify.</Empty>
      </Panel>
    </div>
  );
}
