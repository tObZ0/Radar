"use client";

import { QrCode, XCircle } from "lucide-react";
import { useState } from "react";
import type { RequestStatus } from "@shade/stealth";
import { Panel, PanelBody } from "@/components/ui/panel";
import { Badge } from "@/components/ui/states";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy";
import { Dialog } from "@/components/ui/dialog";
import { QRCode } from "@/components/ui/qr";
import { ExplorerLink } from "@/components/explorer-link";
import { TokenAmount } from "@/components/token-amount";
import type { RequestTracking, StoredRequest } from "@/lib/merchant";
import { formatAmount, shortHex, timeAgo } from "@/lib/format";

const tones: Record<RequestStatus, "neutral" | "ok" | "warn" | "bad"> = { open: "neutral", partial: "warn", paid: "ok", overpaid: "ok", expired: "bad", cancelled: "bad" };

export function StatusBadge({ status }: { status: RequestStatus }) {
  return (
    <Badge tone={tones[status]} dot>
      {status}
    </Badge>
  );
}

export function Amount({ asset, amount, chainId }: { asset: string; amount: bigint; chainId: number }) {
  return asset === "native" ? <span className="tabular">{formatAmount(amount, 18)} HYPE</span> : <TokenAmount chainId={chainId} token={asset as `0x${string}`} amount={amount} />;
}

export function RecordCard({ record, tracking, onCancel }: { record: StoredRequest; tracking: RequestTracking; onCancel: () => void }) {
  const r = record.signed;
  const [qr, setQr] = useState(false);
  const target = r.amount ? BigInt(r.amount) : undefined;
  const pct = target ? Math.min(100, Number((tracking.paid * 100n) / target)) : tracking.paid > 0n ? 100 : 0;
  const active = tracking.status === "open" || tracking.status === "partial";
  return (
    <Panel className="overflow-hidden">
      <PanelBody className="grid gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {r.invoice ? <span className="font-mono text-xs text-mist">{r.invoice.number}</span> : <span className="font-mono text-xs text-mist">REQ {r.id.slice(2, 8).toUpperCase()}</span>}
              <StatusBadge status={tracking.status} />
            </div>
            <div className="mt-2 truncate text-[15px]">{r.invoice ? `${r.invoice.customer ? `${r.invoice.customer} · ` : ""}${r.invoice.items.length} item${r.invoice.items.length > 1 ? "s" : ""}` : r.memo || "Payment request"}</div>
            <div className="mt-1 text-xs text-mist">
              Created {timeAgo(r.createdAt * 1000)}
              {r.expiresAt ? ` · ${Date.now() / 1000 > r.expiresAt ? "expired" : "expires"} ${new Date(r.expiresAt * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}
              {r.invoice?.dueAt ? ` · due ${new Date(r.invoice.dueAt * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}
            </div>
          </div>
          <div className="text-right">
            <div className="font-display text-3xl">{target !== undefined ? <Amount asset={r.asset} amount={target} chainId={r.chainId} /> : "Open amount"}</div>
            <div className="mt-1 text-xs text-mist">
              Paid <Amount asset={r.asset} amount={tracking.paid} chainId={r.chainId} />
            </div>
          </div>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-steel">
          <div className="h-full rounded-full bg-bone transition-[width] duration-700" style={{ width: `${pct}%` }} />
        </div>
        {tracking.payments.length > 0 && (
          <div className="grid gap-1.5">
            {tracking.payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg bg-ink px-3 py-2 text-xs text-mist">
                <span>
                  {p.decoded.amount !== undefined ? <Amount asset={p.decoded.kind === "erc20" ? p.decoded.token! : "native"} amount={p.decoded.amount} chainId={r.chainId} /> : "—"} · {p.sender ? `from ${shortHex(p.sender)}` : "receipt"} · {p.timestamp ? timeAgo(p.timestamp) : ""}
                </span>
                {p.txHash && <ExplorerLink tx={p.txHash} chainId={r.chainId}>tx</ExplorerLink>}
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton value={record.link} label="Copy link" />
          <Button size="sm" variant="ghost" onClick={() => setQr(true)}>
            <QrCode className="size-3.5" /> QR
          </Button>
          {active && (
            <Button size="sm" variant="ghost" className="ml-auto text-mist" onClick={onCancel}>
              <XCircle className="size-3.5" /> Cancel
            </Button>
          )}
        </div>
      </PanelBody>
      <Dialog open={qr} onClose={() => setQr(false)} title={r.invoice ? `Invoice ${r.invoice.number}` : "Payment request"} description="Scan to open the payment page. The request is signed by your stealth identity.">
        <div className="grid justify-items-center gap-4">
          <QRCode value={record.link} className="size-72" />
          <CopyButton value={record.link} label="Copy link" />
        </div>
      </Dialog>
    </Panel>
  );
}
