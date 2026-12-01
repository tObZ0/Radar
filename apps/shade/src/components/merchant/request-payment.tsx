"use client";

import { motion } from "framer-motion";
import { BadgeCheck, CircleAlert, Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { useChainId, useSwitchChain } from "wagmi";
import { decodeRequest, metaAddressFingerprint, requestMeta, verifyRequest, type SignedRequest } from "@shade/stealth";
import { networkByChainId } from "@/config";
import { SendForm } from "@/components/send/send-form";
import { Panel, PanelBody } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Notice, Skeleton } from "@/components/ui/states";
import { LogoMark } from "@/components/brand/logo";
import { Amount } from "@/components/merchant/record-card";

type State = { status: "loading" } | { status: "invalid"; message: string } | { status: "ready"; request: SignedRequest; verified: boolean };

const fmtDate = (s: number) => new Date(s * 1000).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

function InvoiceDocument({ r, fingerprint }: { r: SignedRequest; fingerprint: string }) {
  const inv = r.invoice!;
  return (
    <Panel raised className="overflow-hidden">
      <PanelBody className="grid gap-8 p-8 md:p-10">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <div className="eyebrow">Invoice</div>
            <div className="mt-2 font-display text-4xl">{inv.merchant}</div>
            <div className="mt-1 font-mono text-xs text-mist">{fingerprint}</div>
          </div>
          <div className="text-right text-sm">
            <div className="font-mono text-silver">{inv.number}</div>
            <div className="mt-1 text-mist">Issued {fmtDate(r.createdAt)}</div>
            {inv.dueAt && <div className="text-mist">Due {fmtDate(inv.dueAt)}</div>}
            {inv.customer && <div className="mt-3 text-silver">Bill to {inv.customer}</div>}
          </div>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-mist">
              <th className="pb-3 font-normal">Item</th>
              <th className="pb-3 text-right font-normal">Qty</th>
              <th className="pb-3 text-right font-normal">Unit</th>
              <th className="pb-3 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((i, n) => (
              <tr key={n} className="border-b border-line/60">
                <td className="py-3 pr-4">{i.description}</td>
                <td className="py-3 text-right tabular text-silver">{i.quantity}</td>
                <td className="py-3 text-right text-silver">
                  <Amount asset={r.asset} amount={BigInt(i.unitPrice)} chainId={r.chainId} />
                </td>
                <td className="py-3 text-right">
                  <Amount asset={r.asset} amount={BigInt(i.unitPrice) * BigInt(i.quantity)} chainId={r.chainId} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-end justify-between gap-6">
          <p className="max-w-sm text-sm text-mist">{inv.notes}</p>
          <div className="text-right">
            <div className="eyebrow">Total due</div>
            <div className="mt-2 font-display text-4xl">
              <Amount asset={r.asset} amount={BigInt(r.amount!)} chainId={r.chainId} />
            </div>
          </div>
        </div>
      </PanelBody>
    </Panel>
  );
}

export function RequestPayment({ encoded }: { encoded: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const appChainId = useChainId();
  const { switchChain, isPending } = useSwitchChain();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const request = decodeRequest(encoded);
        const verified = await verifyRequest(request);
        if (!cancelled) setState({ status: "ready", request, verified });
      } catch (e) {
        if (!cancelled) setState({ status: "invalid", message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [encoded]);

  if (state.status === "loading") return <Skeleton className="h-96" />;
  if (state.status === "invalid") {
    return (
      <EmptyState icon={<LogoMark className="size-6" />} title="This request can't be used">
        {state.message}
      </EmptyState>
    );
  }

  const r = state.request;
  const meta = requestMeta(r);
  const fingerprint = metaAddressFingerprint(meta);
  const expired = !!r.expiresAt && Date.now() / 1000 > r.expiresAt;
  const network = networkByChainId(r.chainId);
  const onChain = appChainId === r.chainId;
  const name = r.invoice?.merchant;

  return (
    <div className="grid gap-8">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="max-w-3xl">
        <div className="eyebrow mb-4 flex items-center gap-3">
          {r.kind === "invoice" ? "Invoice" : "Payment request"}
          {state.verified ? (
            <Badge tone="ok">
              <BadgeCheck className="size-3" /> signed by {fingerprint}
            </Badge>
          ) : (
            <Badge tone="bad">signature invalid</Badge>
          )}
        </div>
        <h1 className="font-display text-5xl leading-[1.02] md:text-6xl">
          {r.amount ? (
            <>
              Pay <Amount asset={r.asset} amount={BigInt(r.amount)} chainId={r.chainId} />
            </>
          ) : (
            <>Pay {name ?? fingerprint}</>
          )}
        </h1>
        {r.memo && <p className="mt-4 text-lg text-silver">“{r.memo}”</p>}
        {r.expiresAt && (
          <p className="mt-3 inline-flex items-center gap-2 text-sm text-mist">
            <Clock className="size-3.5" /> {expired ? "Expired" : "Expires"} {fmtDate(r.expiresAt)}
          </p>
        )}
      </motion.div>

      {r.kind === "invoice" && <InvoiceDocument r={r} fingerprint={fingerprint} />}

      {!state.verified ? (
        <Notice tone="bad" title="Do not pay this request" icon={<CircleAlert className="size-4" />}>
          Its signature does not match the identity it pays. It may have been altered after it was created.
        </Notice>
      ) : expired ? (
        <Notice tone="warn" title="This request has expired">
          Ask the recipient for a new link.
        </Notice>
      ) : !network ? (
        <Notice tone="bad">This request is for chain {r.chainId}, which this SHADE deployment does not support.</Notice>
      ) : !onChain ? (
        <Panel>
          <PanelBody className="flex flex-wrap items-center justify-between gap-4">
            <span className="text-sm text-silver">This request is payable on {network.chain.name}.</span>
            <Button variant="secondary" loading={isPending} onClick={() => switchChain({ chainId: r.chainId })}>
              Switch to {network.chain.name}
            </Button>
          </PanelBody>
        </Panel>
      ) : (
        <SendForm
          preset={{
            recipient: { meta, fingerprint, source: "link" },
            recipientLabel: name ? `${name} · ${fingerprint}` : fingerprint,
            asset: r.asset === "native" ? { kind: "native" } : { kind: "erc20", token: r.asset },
            amount: r.amount ? BigInt(r.amount) : undefined,
            invoiceId: r.id,
            memo: r.invoice ? `${r.invoice.number} · ${r.invoice.merchant}` : r.memo,
            source: r.kind === "invoice" ? "invoice" : "request",
          }}
        />
      )}
    </div>
  );
}
