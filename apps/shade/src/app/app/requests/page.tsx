"use client";

import { Link2, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { parseUnits } from "viem";
import { newRequestId, type RequestBody } from "@shade/stealth";
import { PageHeader } from "@/components/shell/page-header";
import { IdentityGate } from "@/components/identity/identity-gate";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { EmptyState, Notice, Skeleton } from "@/components/ui/states";
import { CopyButton } from "@/components/ui/copy";
import { QRCode } from "@/components/ui/qr";
import { AssetPicker, useAssetChoice, type AssetChoice } from "@/components/merchant/asset-picker";
import { RecordCard } from "@/components/merchant/record-card";
import { useMerchantRecords } from "@/hooks/use-merchant";
import { useScanner } from "@/hooks/use-scan";
import { trackRequest, type StoredRequest } from "@/lib/merchant";
import type { UnlockedSession } from "@/lib/vault/session";

const EXPIRY = [
  { label: "No expiry", seconds: 0 },
  { label: "1 hour", seconds: 3600 },
  { label: "24 hours", seconds: 86400 },
  { label: "7 days", seconds: 7 * 86400 },
  { label: "30 days", seconds: 30 * 86400 },
];

function NewRequest({ open, onClose, session }: { open: boolean; onClose: () => void; session: UnlockedSession }) {
  const { create } = useMerchantRecords(session, "requests");
  const s = useScanner(session, { auto: false });
  const chain = s.network.chain;
  const [choice, setChoice] = useState<AssetChoice>({ kind: "native", tokenText: "" });
  const info = useAssetChoice(chain.id, choice, chain.nativeCurrency.symbol);
  const [fixed, setFixed] = useState(true);
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [expiry, setExpiry] = useState(86400);
  const [created, setCreated] = useState<StoredRequest>();

  let amountError: string | undefined;
  let base: bigint | undefined;
  if (fixed && amount && info.decimals !== undefined) {
    try {
      base = parseUnits(amount, info.decimals);
      if (base <= 0n) amountError = "Must be greater than zero";
    } catch {
      amountError = "Invalid amount";
    }
  }
  const ready = !!info.asset && (!fixed || (base !== undefined && !amountError)) && session.mode === "full";

  async function submit() {
    if (!ready) return;
    const now = Math.floor(Date.now() / 1000);
    const body: RequestBody = {
      v: 1,
      kind: "request",
      id: newRequestId(),
      chainId: chain.id,
      to: session.metaHex,
      asset: info.asset!,
      ...(fixed && base !== undefined ? { amount: base.toString() } : {}),
      ...(memo.trim() ? { memo: memo.trim() } : {}),
      createdAt: now,
      ...(expiry ? { expiresAt: now + expiry } : {}),
    };
    setCreated(await create.mutateAsync(body));
  }

  const close = () => {
    setCreated(undefined);
    setAmount("");
    setMemo("");
    onClose();
  };

  return (
    <Dialog open={open} onClose={close} title={created ? "Request ready" : "New payment request"} description={created ? "Share this link. Payments made through it are tagged privately so they show up against this request." : "Signed with your stealth identity so payers can verify it really comes from you."}>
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
          <AssetPicker value={choice} onChange={setChoice} chainId={chain.id} nativeSymbol={chain.nativeCurrency.symbol} />
          <div className="grid gap-3">
            <label className="flex items-center gap-3 text-sm text-silver">
              <input type="checkbox" className="size-4 accent-[#ededee]" checked={!fixed} onChange={(e) => setFixed(!e.target.checked)} /> Let the payer choose the amount
            </label>
            {fixed && (
              <Field label={`Amount${info.symbol ? ` (${info.symbol})` : ""}`} error={amountError}>
                {(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value.replace(",", "."))} inputMode="decimal" placeholder="0.00" className="font-display text-2xl" />}
              </Field>
            )}
          </div>
          <Field label="Memo" hint="Visible to anyone holding the link. Never written on-chain.">
            {(p) => <Textarea {...p} value={memo} maxLength={280} onChange={(e) => setMemo(e.target.value)} placeholder="What is this payment for?" className="min-h-20" />}
          </Field>
          <Field label="Expires">
            {(p) => (
              <Select {...p} value={expiry} onChange={(e) => setExpiry(Number(e.target.value))}>
                {EXPIRY.map((e) => (
                  <option key={e.seconds} value={e.seconds}>
                    {e.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {create.error && <Notice tone="bad">{(create.error as Error).message}</Notice>}
          {session.mode !== "full" && <Notice tone="warn">Watch-only sessions cannot sign requests.</Notice>}
          <Button size="lg" disabled={!ready} loading={create.isPending} onClick={submit}>
            Create signed request
          </Button>
        </div>
      )}
    </Dialog>
  );
}

function RequestsView({ session }: { session: UnlockedSession }) {
  const { list, cancel } = useMerchantRecords(session, "requests");
  const s = useScanner(session);
  const [open, setOpen] = useState(false);
  const tracked = useMemo(() => (list.data ?? []).map((r) => ({ r, t: trackRequest(r, s.payments) })), [list.data, s.payments]);
  return (
    <>
      <div className="mb-5 flex justify-end">
        <Button onClick={() => setOpen(true)}>
          <Plus className="size-4" /> New request
        </Button>
      </div>
      {list.isLoading ? (
        <Skeleton className="h-40" />
      ) : tracked.length === 0 ? (
        <div className="surface">
          <EmptyState icon={<Link2 className="size-5" />} title="No requests yet" action={<Button onClick={() => setOpen(true)}>Create your first request</Button>}>
            Ask for a specific amount, with a memo and an expiry. Payments are matched to the request privately when you scan.
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {tracked.map(({ r, t }) => (
            <RecordCard key={r.signed.id} record={r} tracking={t} onCancel={() => cancel.mutate(r.signed.id)} />
          ))}
        </div>
      )}
      <NewRequest open={open} onClose={() => setOpen(false)} session={session} />
    </>
  );
}

export default function RequestsPage() {
  return (
    <>
      <PageHeader eyebrow="Merchant" title="Payment requests" description="Reusable, signed links for a specific amount and purpose. Every payment still lands at its own one-time address." />
      <IdentityGate title="Unlock to manage requests">{(session) => <RequestsView session={session} />}</IdentityGate>
    </>
  );
}
