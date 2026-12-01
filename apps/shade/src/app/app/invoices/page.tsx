"use client";

import { FileText, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { parseUnits } from "viem";
import { invoiceTotal, newRequestId, type LineItem, type RequestBody } from "@shade/stealth";
import { PageHeader } from "@/components/shell/page-header";
import { IdentityGate } from "@/components/identity/identity-gate";
import { Panel, PanelBody, Stat } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { EmptyState, Notice, Skeleton } from "@/components/ui/states";
import { CopyButton } from "@/components/ui/copy";
import { QRCode } from "@/components/ui/qr";
import { AssetPicker, useAssetChoice, type AssetChoice } from "@/components/merchant/asset-picker";
import { Amount, RecordCard } from "@/components/merchant/record-card";
import { useMerchantRecords } from "@/hooks/use-merchant";
import { useScanner } from "@/hooks/use-scan";
import { nextInvoiceNumber, trackRequest, type StoredRequest } from "@/lib/merchant";
import type { UnlockedSession } from "@/lib/vault/session";
import { formatAmount } from "@/lib/format";

type Row = { description: string; quantity: string; price: string };
const emptyRow = (): Row => ({ description: "", quantity: "1", price: "" });

function NewInvoice({ open, onClose, session, existing }: { open: boolean; onClose: () => void; session: UnlockedSession; existing: StoredRequest[] }) {
  const { create } = useMerchantRecords(session, "invoices");
  const s = useScanner(session, { auto: false });
  const chain = s.network.chain;
  const [choice, setChoice] = useState<AssetChoice>({ kind: "native", tokenText: "" });
  const info = useAssetChoice(chain.id, choice, chain.nativeCurrency.symbol);
  const [merchant, setMerchant] = useState("");
  const [customer, setCustomer] = useState("");
  const [number, setNumber] = useState("");
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [dueDays, setDueDays] = useState(14);
  const [notes, setNotes] = useState("");
  const [created, setCreated] = useState<StoredRequest>();

  useEffect(() => {
    if (!open) return;
    setNumber(nextInvoiceNumber(existing));
    try {
      setMerchant(localStorage.getItem("shade:merchant-name") ?? "");
    } catch {
      /* ignore */
    }
  }, [open, existing]);

  const parsed = useMemo(() => {
    if (info.decimals === undefined) return { items: [] as LineItem[], error: undefined as string | undefined };
    try {
      const items = rows
        .filter((r) => r.description.trim() || r.price)
        .map((r) => {
          const quantity = Number(r.quantity);
          if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error("Quantities must be whole numbers");
          if (!r.description.trim()) throw new Error("Every line needs a description");
          return { description: r.description.trim(), quantity, unitPrice: parseUnits(r.price || "0", info.decimals!).toString() };
        });
      return { items, error: undefined };
    } catch (e) {
      return { items: [], error: (e as Error).message };
    }
  }, [rows, info.decimals]);
  const total = parsed.items.length ? invoiceTotal(parsed.items) : 0n;
  const ready = !!info.asset && !!merchant.trim() && !!number.trim() && parsed.items.length > 0 && !parsed.error && total > 0n && session.mode === "full";

  async function submit() {
    const now = Math.floor(Date.now() / 1000);
    const body: RequestBody = {
      v: 1,
      kind: "invoice",
      id: newRequestId(),
      chainId: chain.id,
      to: session.metaHex,
      asset: info.asset!,
      amount: total.toString(),
      createdAt: now,
      invoice: {
        number: number.trim(),
        merchant: merchant.trim(),
        ...(customer.trim() ? { customer: customer.trim() } : {}),
        items: parsed.items,
        ...(dueDays ? { dueAt: now + dueDays * 86400 } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      },
    };
    try {
      localStorage.setItem("shade:merchant-name", merchant.trim());
    } catch {
      /* ignore */
    }
    setCreated(await create.mutateAsync(body));
  }

  const close = () => {
    setCreated(undefined);
    setRows([emptyRow()]);
    setCustomer("");
    setNotes("");
    onClose();
  };

  return (
    <Dialog open={open} onClose={close} className="sm:max-w-2xl" title={created ? `Invoice ${created.signed.invoice?.number} ready` : "New invoice"} description={created ? "Send the link to your customer. Payments are recognised automatically when you scan." : "Itemised, signed by your stealth identity, and paid to one-time addresses."}>
      {created ? (
        <div className="grid justify-items-center gap-5">
          <QRCode value={created.link} className="size-60" />
          <code className="w-full break-all rounded-xl bg-ink p-3 font-mono text-[11px] text-silver">{created.link}</code>
          <div className="flex gap-2">
            <CopyButton value={created.link} label="Copy link" />
            <Button size="sm" variant="secondary" onClick={close}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="From">{(p) => <Input {...p} value={merchant} maxLength={80} onChange={(e) => setMerchant(e.target.value)} placeholder="Your business" />}</Field>
            <Field label="Bill to">{(p) => <Input {...p} value={customer} maxLength={80} onChange={(e) => setCustomer(e.target.value)} placeholder="Customer (optional)" />}</Field>
            <Field label="Number">{(p) => <Input {...p} value={number} maxLength={32} onChange={(e) => setNumber(e.target.value)} className="font-mono" />}</Field>
          </div>
          <AssetPicker value={choice} onChange={setChoice} chainId={chain.id} nativeSymbol={chain.nativeCurrency.symbol} />
          <div className="grid gap-2">
            <div className="grid grid-cols-[1fr_70px_120px_32px] gap-2 text-[13px] font-medium text-silver">
              <span>Item</span>
              <span>Qty</span>
              <span>Unit price</span>
              <span />
            </div>
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-[1fr_70px_120px_32px] gap-2">
                <Input aria-label="Item description" value={r.description} maxLength={120} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} placeholder="Description" />
                <Input aria-label="Quantity" value={r.quantity} inputMode="numeric" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, quantity: e.target.value.replace(/\D/g, "") } : x)))} />
                <Input aria-label="Unit price" value={r.price} inputMode="decimal" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, price: e.target.value.replace(",", ".") } : x)))} placeholder="0.00" />
                <button className="grid place-items-center rounded-lg text-mist hover:bg-white/5 hover:text-bone disabled:opacity-30" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove line">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            <Button size="sm" variant="ghost" className="justify-self-start" disabled={rows.length >= 50} onClick={() => setRows([...rows, emptyRow()])}>
              <Plus className="size-3.5" /> Add line
            </Button>
            {parsed.error && <p className="text-xs text-bad">{parsed.error}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Payment due">
              {(p) => (
                <Select {...p} value={dueDays} onChange={(e) => setDueDays(Number(e.target.value))}>
                  {[0, 7, 14, 30, 60].map((d) => (
                    <option key={d} value={d}>
                      {d ? `In ${d} days` : "On receipt"}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="flex items-end justify-end rounded-xl bg-ink px-4 py-3">
              <div className="text-right">
                <div className="eyebrow">Total</div>
                <div className="mt-1 font-display text-3xl tabular">
                  {info.decimals !== undefined ? formatAmount(total, info.decimals) : "—"} <span className="text-base text-mist">{info.symbol}</span>
                </div>
              </div>
            </div>
          </div>
          <Field label="Notes">{(p) => <Textarea {...p} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="Payment terms, thanks… (optional)" className="min-h-16" />}</Field>
          {create.error && <Notice tone="bad">{(create.error as Error).message}</Notice>}
          <Button size="lg" disabled={!ready} loading={create.isPending} onClick={submit}>
            Create signed invoice
          </Button>
        </div>
      )}
    </Dialog>
  );
}

function InvoicesView({ session }: { session: UnlockedSession }) {
  const { list, cancel } = useMerchantRecords(session, "invoices");
  const s = useScanner(session);
  const [open, setOpen] = useState(false);
  const tracked = useMemo(() => (list.data ?? []).map((r) => ({ r, t: trackRequest(r, s.payments) })), [list.data, s.payments]);
  const outstanding = tracked.filter(({ t }) => t.status === "open" || t.status === "partial");
  const paid = tracked.filter(({ t }) => t.status === "paid" || t.status === "overpaid");
  const nativeOutstanding = outstanding.filter(({ r }) => r.signed.asset === "native").reduce((a, { r, t }) => a + BigInt(r.signed.amount ?? 0) - t.paid, 0n);

  return (
    <>
      <Panel className="mb-5">
        <PanelBody className="grid gap-6 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
          <Stat label="Outstanding" value={outstanding.length} hint={nativeOutstanding > 0n ? <Amount asset="native" amount={nativeOutstanding} chainId={s.network.chain.id} /> : "nothing due"} />
          <Stat label="Paid" value={paid.length} />
          <Stat label="All invoices" value={tracked.length} />
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" /> New invoice
          </Button>
        </PanelBody>
      </Panel>
      {list.isLoading ? (
        <Skeleton className="h-40" />
      ) : tracked.length === 0 ? (
        <div className="surface">
          <EmptyState icon={<FileText className="size-5" />} title="No invoices yet" action={<Button onClick={() => setOpen(true)}>Create an invoice</Button>}>
            Itemised invoices your customers can verify and pay privately. Status updates automatically when you scan.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {tracked.map(({ r, t }) => (
            <RecordCard key={r.signed.id} record={r} tracking={t} onCancel={() => cancel.mutate(r.signed.id)} />
          ))}
        </div>
      )}
      <NewInvoice open={open} onClose={() => setOpen(false)} session={session} existing={list.data ?? []} />
    </>
  );
}

export default function InvoicesPage() {
  return (
    <>
      <PageHeader eyebrow="Merchant" title="Invoices" description="Bill customers without publishing your revenue. Each invoice is paid to its own one-time address and matched to you through a private tag." />
      <IdentityGate title="Unlock to manage invoices">{(session) => <InvoicesView session={session} />}</IdentityGate>
    </>
  );
}

