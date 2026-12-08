"use client";
import { useApi } from "@/lib/client/api";
import { PageHeader } from "@/components/shell/page-header";
import { Empty, Panel, PanelHeader, Skeleton } from "@/components/ui/primitives";
import { WalletSearch } from "./wallet-search";
import { DemoWallets } from "./demo-wallets";
import { WalletTable, type WalletRow } from "./wallet-table";

/** Entry page for wallet-scoped sections: pick an analysed wallet or start a new investigation. */
export function WalletPicker({ title, subtitle, sub }: { title: string; subtitle: string; sub: string }) {
  const q = useApi<{ rows: WalletRow[] }>(["profiles", "picker"], "/api/profiles?sort=updated");
  return (
    <div className="space-y-4">
      <PageHeader title={title} subtitle={subtitle} />
      <Panel className="p-4">
        <WalletSearch />
        <div className="mt-4">
          <DemoWallets compact />
        </div>
      </Panel>
      <Panel>
        <PanelHeader title="Choose an analysed wallet" />
        {q.isLoading ? <Skeleton className="m-4 h-32" /> : q.data?.rows.length ? <WalletTable rows={q.data.rows.slice(0, 20)} sub={sub} /> : <Empty title="No wallets analysed yet" />}
      </Panel>
    </div>
  );
}
