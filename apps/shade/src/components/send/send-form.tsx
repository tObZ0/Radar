"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, CircleAlert, Coins, Fingerprint, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatUnits, isAddress, parseUnits, type Address, type Hex } from "viem";
import { useChainId, useConnection, usePublicClient, useSwitchChain, useWalletClient } from "wagmi";
import { encodeReceipt, type Asset } from "@shade/stealth";
import { networkByChainId, primaryNetwork } from "@/config";
import { Panel, PanelBody } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { Badge, Notice, Spinner } from "@/components/ui/states";
import { CopyButton } from "@/components/ui/copy";
import { ExplorerLink } from "@/components/explorer-link";
import { WalletButton } from "@/components/shell/wallet-button";
import { useProtocolStatus } from "@/hooks/use-protocol-status";
import { useBalances, useTokenInfo } from "@/hooks/use-token";
import { useSession } from "@/hooks/use-identity";
import { resolveRecipient, type ResolvedRecipient } from "@/lib/send/recipient";
import { buildPaymentPlan, callLabel, type PaymentPlan } from "@/lib/send/plan";
import { estimatePlanFees, suggestGasStipend, type PlanFeeEstimate } from "@/lib/send/fees";
import { executePlan, PaymentExecutionError, type ExecutionProgress } from "@/lib/send/execute";
import { newId, patchHistory, recordHistory, type SentEntry } from "@/lib/history";
import { appOrigin } from "@/lib/links";
import { formatAmount, shortHex } from "@/lib/format";
import { cn } from "@/lib/cn";

export interface SendPreset {
  recipient?: ResolvedRecipient;
  asset?: Asset;
  amount?: bigint;
  invoiceId?: Hex;
  memo?: string;
  source?: SentEntry["recipientSource"];
  /** Text shown in the summary in place of the recipient field. */
  recipientLabel?: string;
}

type Phase = "edit" | "review" | "executing" | "done" | "failed";

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function SendForm({ preset, initialRecipient = "" }: { preset?: SendPreset; initialRecipient?: string }) {
  const appChainId = useChainId();
  const network = networkByChainId(appChainId) ?? primaryNetwork;
  const chain = network.chain;
  const client = usePublicClient({ chainId: chain.id });
  const { data: wallet } = useWalletClient({ chainId: chain.id });
  const { address, status, chainId: walletChainId } = useConnection();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { data: protocol } = useProtocolStatus(network);
  const session = useSession();

  // ---- recipient
  const [recipientText, setRecipientText] = useState(initialRecipient);
  const debounced = useDebounced(recipientText);
  const [recipient, setRecipient] = useState<ResolvedRecipient | undefined>(preset?.recipient);
  const [recipientError, setRecipientError] = useState<string>();
  const [resolving, setResolving] = useState(false);
  useEffect(() => {
    if (preset?.recipient) return;
    if (!debounced.trim()) {
      setRecipient(undefined);
      setRecipientError(undefined);
      return;
    }
    let cancelled = false;
    setResolving(true);
    resolveRecipient(debounced, { client: client ?? undefined, registry: protocol?.canUseRegistry ? network.registry?.address : undefined })
      .then((r) => !cancelled && (setRecipient(r), setRecipientError(undefined)))
      .catch((e) => !cancelled && (setRecipient(undefined), setRecipientError(e.message)))
      .finally(() => !cancelled && setResolving(false));
    return () => {
      cancelled = true;
    };
  }, [debounced, preset?.recipient, client, protocol?.canUseRegistry, network.registry?.address]);

  // ---- asset + amount
  const [assetKind, setAssetKind] = useState<"native" | "erc20">(preset?.asset?.kind ?? "native");
  const [tokenText, setTokenText] = useState(preset?.asset?.kind === "erc20" ? preset.asset.token : "");
  const token = useTokenInfo(chain.id, assetKind === "erc20" ? tokenText.trim() : undefined);
  const decimals = assetKind === "native" ? chain.nativeCurrency.decimals : token.data?.decimals;
  const symbol = assetKind === "native" ? chain.nativeCurrency.symbol : token.data?.symbol;
  const [amountText, setAmountText] = useState(preset?.amount !== undefined && preset.asset ? "" : "");
  const balances = useBalances(chain.id, address, assetKind === "erc20" && token.data ? token.data.address : undefined);

  const amount = useMemo(() => {
    if (preset?.amount !== undefined) return preset.amount;
    if (decimals === undefined || !/^\d*\.?\d*$/.test(amountText) || !amountText || amountText === ".") return undefined;
    try {
      return parseUnits(amountText, decimals);
    } catch {
      return undefined;
    }
  }, [amountText, decimals, preset?.amount]);

  // ---- gas allowance for token payments
  const [stipend, setStipend] = useState<bigint>();
  const [stipendText, setStipendText] = useState("");
  useEffect(() => {
    if (assetKind !== "erc20" || !client || stipend !== undefined) return;
    suggestGasStipend(client).then((s) => {
      setStipend(s);
      setStipendText(formatUnits(s, 18));
    });
  }, [assetKind, client, stipend]);
  useEffect(() => {
    if (!stipendText) return;
    try {
      setStipend(parseUnits(stipendText, 18));
    } catch {
      /* keep last valid */
    }
  }, [stipendText]);

  // ---- review / execution
  const [phase, setPhase] = useState<Phase>("edit");
  const [plan, setPlan] = useState<PaymentPlan>();
  const [fees, setFees] = useState<PlanFeeEstimate>();
  const [reviewError, setReviewError] = useState<string>();
  const [reviewing, setReviewing] = useState(false);
  const [progress, setProgress] = useState<ExecutionProgress>();
  const [hashes, setHashes] = useState<Hex[]>([]);
  const [failure, setFailure] = useState<{ message: string; completed: Hex[]; failedIndex: number }>();

  const asset: Asset | undefined = assetKind === "native" ? { kind: "native" } : token.data ? { kind: "erc20", token: token.data.address } : undefined;
  const wrongChain = status === "connected" && walletChainId !== chain.id;

  const problems: string[] = [];
  if (!protocol?.canAnnounce) problems.push(`The ERC-5564 announcer is not available on ${chain.name}.`);
  if (!recipient) problems.push("Choose a recipient.");
  if (!asset) problems.push(assetKind === "erc20" ? "Enter a valid token contract." : "Choose an asset.");
  if (!amount || amount <= 0n) problems.push("Enter an amount.");
  if (balances.data && amount) {
    if (assetKind === "native" && balances.data.native < amount) problems.push(`Insufficient ${symbol} balance.`);
    if (assetKind === "erc20" && balances.data.token !== undefined && balances.data.token < amount) problems.push(`Insufficient ${symbol} balance.`);
  }

  async function review() {
    if (!recipient || !asset || !amount || !client || !address || !network.announcer) return;
    setReviewing(true);
    setReviewError(undefined);
    try {
      const p = buildPaymentPlan({ chainId: chain.id, meta: recipient.meta, asset, amount, announcer: network.announcer.address, stipend: stipend ?? 0n, invoiceId: preset?.invoiceId });
      const f = await estimatePlanFees(client, address, p);
      const bal = await client.getBalance({ address });
      if (bal < f.maxNativeOut) throw new Error(`You need up to ${formatAmount(f.maxNativeOut, 18)} ${chain.nativeCurrency.symbol} for this payment including network fees.`);
      setPlan(p);
      setFees(f);
      setPhase("review");
    } catch (e) {
      setReviewError((e as Error).message.split("\n")[0]);
    } finally {
      setReviewing(false);
    }
  }

  async function execute() {
    if (!plan || !wallet || !client || !address || !recipient || decimals === undefined || !symbol) return;
    setPhase("executing");
    setFailure(undefined);
    const id = newId();
    const store = session.status === "unlocked" ? session.store : undefined;
    const entry: SentEntry = {
      kind: "sent",
      id,
      chainId: chain.id,
      createdAt: Date.now(),
      asset: plan.asset,
      symbol,
      decimals,
      amount: plan.amount,
      stipend: plan.stipend,
      recipientFingerprint: recipient.fingerprint,
      recipientSource: preset?.source ?? recipient.source,
      stealthAddress: plan.stealth.stealthAddress,
      ephemeralPublicKey: plan.stealth.ephemeralPublicKey,
      hashes: [],
      status: "pending",
      memo: preset?.memo,
    };
    // Persist before the first signature so a closed tab never loses the receipt.
    await store?.update("history", [], (h: SentEntry[]) => [...h, entry]).catch(() => {});
    try {
      const res = await executePlan({
        wallet,
        client,
        account: address,
        chain,
        plan,
        onProgress: (p) => {
          setProgress(p);
          if (p.phase === "confirmed" && p.hash) setHashes((h) => [...h, p.hash!]);
        },
      });
      setHashes(res.hashes);
      if (store) await patchHistory<SentEntry>(store, id, { hashes: res.hashes, status: "complete" });
      setPhase("done");
    } catch (e) {
      const err = e instanceof PaymentExecutionError ? e : new PaymentExecutionError((e as Error).message, [], 0);
      const valueMoved = err.completed.length > 0 && plan.calls[err.failedIndex]?.kind === "announce";
      if (store) await patchHistory<SentEntry>(store, id, { hashes: err.completed, status: valueMoved ? "unannounced" : "failed", error: err.message });
      setFailure({ message: err.message, completed: err.completed, failedIndex: err.failedIndex });
      setPhase("failed");
    }
  }

  const receipt = plan ? encodeReceipt({ ...plan.receipt, txHash: hashes[0] }) : "";
  const receiptLink = receipt ? `${appOrigin()}/app/collect#receipt=${encodeURIComponent(receipt)}` : "";
  const fmt = (v: bigint) => (decimals === undefined ? "—" : formatAmount(v, decimals));

  // ---------- render
  if (phase === "done" && plan) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", bounce: 0.2 }}>
        <Panel raised className="mx-auto max-w-xl overflow-hidden">
          <PanelBody className="grid justify-items-center gap-6 py-12 text-center">
            <div className="grid size-14 place-items-center rounded-full bg-ok/10 text-ok shadow-[inset_0_0_0_1px_rgb(185_220_196/0.25)]">
              <Check className="size-6" />
            </div>
            <div>
              <h2 className="font-display text-4xl">Sent in private.</h2>
              <p className="mt-3 text-sm text-mist">
                {fmt(plan.amount)} {symbol} is at a one-time address only {recipient?.fingerprint} can open.
              </p>
            </div>
            <div className="grid w-full gap-2 text-left text-xs">
              {hashes.map((h, i) => (
                <div key={h} className="flex items-center justify-between rounded-lg bg-ink px-3 py-2">
                  <span className="text-mist">{callLabel[plan.calls[i]?.kind ?? "announce"]}</span>
                  <ExplorerLink tx={h} chainId={chain.id} />
                </div>
              ))}
            </div>
            <div className="grid w-full gap-2 rounded-xl bg-ink p-4 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs text-silver">Receipt (optional, for the recipient)</span>
                <CopyButton value={receiptLink} label="Copy receipt link" />
              </div>
              <p className="text-xs text-mist">The payment is announced on-chain, so the recipient finds it by scanning. The receipt is a backup.</p>
            </div>
            <Button variant="secondary" onClick={() => (setPhase("edit"), setPlan(undefined), setHashes([]), !preset?.amount && setAmountText(""))}>
              Send another
            </Button>
          </PanelBody>
        </Panel>
      </motion.div>
    );
  }

  const locked = phase !== "edit";

  return (
    <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
      <Panel>
        <PanelBody className="grid gap-6">
          {preset?.recipient ? (
            <div className="flex items-center gap-4 rounded-xl bg-ink p-4">
              <div className="grid size-10 place-items-center rounded-xl bg-steel text-silver">
                <Fingerprint className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="eyebrow">Paying</div>
                <div className="mt-1 font-mono text-sm tracking-wider">{preset.recipientLabel ?? preset.recipient.fingerprint}</div>
              </div>
            </div>
          ) : (
            <Field
              label="Recipient"
              hint={!recipientError && !recipient ? "A SHADE pay link, an ERC-5564 meta-address (st:elysium:0x…), or a wallet that published its stealth keys." : undefined}
              error={recipientError}
              trailing={resolving ? <Spinner className="size-3 text-mist" /> : recipient ? <Badge tone="ok">{recipient.fingerprint}</Badge> : null}
            >
              {(p) => <Input {...p} value={recipientText} disabled={locked} onChange={(e) => setRecipientText(e.target.value)} placeholder="https://…/pay#to=st:elysium:0x… or 0x…" spellCheck={false} autoComplete="off" className="font-mono text-[13px]" />}
            </Field>
          )}
          {recipient?.source === "registry" && !preset?.recipient && (
            <Notice icon={<ShieldCheck className="size-4" />}>Resolved through the ERC-6538 registry entry of {shortHex(recipient.registrant!)}. Funds go to a new stealth address, not to that wallet.</Notice>
          )}

          {!preset?.asset && (
            <div className="grid gap-3">
              <div className="text-[13px] font-medium text-silver">Asset</div>
              <Segmented value={assetKind} onChange={(v) => !locked && setAssetKind(v)} options={[{ value: "native", label: chain.nativeCurrency.symbol }, { value: "erc20", label: "ERC-20 token" }]} />
              {assetKind === "erc20" && (
                <Field label="Token contract" error={tokenText && !isAddress(tokenText.trim()) ? "Not an address" : token.error?.message} hint={token.data ? `${token.data.name} · ${token.data.symbol} · ${token.data.decimals} decimals` : "Paste the token's contract address. SHADE reads its details from the chain."}>
                  {(p) => <Input {...p} value={tokenText} disabled={locked} onChange={(e) => setTokenText(e.target.value)} placeholder="0x…" className="font-mono text-[13px]" spellCheck={false} />}
                </Field>
              )}
            </div>
          )}

          {preset?.amount === undefined ? (
            <Field
              label="Amount"
              trailing={
                balances.data && decimals !== undefined ? (
                  <span className="text-xs text-mist tabular">
                    Balance {fmt(assetKind === "native" ? balances.data.native : (balances.data.token ?? 0n))} {symbol}
                  </span>
                ) : null
              }
            >
              {(p) => (
                <div className="relative">
                  <Input {...p} value={amountText} disabled={locked || decimals === undefined} onChange={(e) => setAmountText(e.target.value.replace(",", "."))} inputMode="decimal" placeholder="0.00" className="h-14 pr-20 font-display text-3xl tabular" />
                  <span className="absolute top-1/2 right-4 -translate-y-1/2 font-mono text-sm text-mist">{symbol ?? ""}</span>
                </div>
              )}
            </Field>
          ) : (
            <div className="rounded-xl bg-ink p-4">
              <div className="eyebrow">Amount requested</div>
              <div className="mt-2 font-display text-4xl tabular">
                {fmt(preset.amount)} <span className="text-xl text-mist">{symbol}</span>
              </div>
            </div>
          )}

          {assetKind === "erc20" && (
            <Field label="Gas allowance for the recipient" hint={`Sent in ${chain.nativeCurrency.symbol} with the tokens so the recipient can collect without funding the address from a wallet that would identify them.`}>
              {(p) => <Input {...p} value={stipendText} disabled={locked} onChange={(e) => setStipendText(e.target.value)} inputMode="decimal" className="font-mono text-[13px]" />}
            </Field>
          )}

          {phase === "edit" && (
            <div className="grid gap-3 pt-1">
              {status !== "connected" ? (
                <WalletButton />
              ) : wrongChain ? (
                <Button size="lg" variant="secondary" loading={switching} onClick={() => switchChain({ chainId: chain.id })}>
                  Switch wallet to {chain.name}
                </Button>
              ) : (
                <Button size="lg" disabled={problems.length > 0} loading={reviewing} onClick={review}>
                  Review payment <ArrowRight className="size-4" />
                </Button>
              )}
              {status === "connected" && problems.length > 0 && (recipientText || amountText || preset) && <p className="text-xs text-mist">{problems[0]}</p>}
              {reviewError && <Notice tone="bad">{reviewError}</Notice>}
            </div>
          )}
        </PanelBody>
      </Panel>

      <div className="grid content-start gap-5">
        <Panel raised>
          <PanelBody className="grid gap-5">
            <div className="eyebrow">Summary</div>
            <dl className="grid gap-3 text-sm">
              <Row k="Recipient" v={recipient ? <span className="font-mono">{recipient.fingerprint}</span> : "—"} />
              <Row k="Amount" v={amount ? `${fmt(amount)} ${symbol}` : "—"} />
              {assetKind === "erc20" && <Row k="Gas allowance" v={stipend !== undefined ? `${formatAmount(stipend, 18)} ${chain.nativeCurrency.symbol}` : "—"} />}
              <Row k="One-time address" v={plan ? <ExplorerLink address={plan.stealth.stealthAddress} chainId={chain.id} /> : <span className="text-mist">generated at review</span>} />
              <Row k="Max network fee" v={fees ? `${formatAmount(fees.maxNetworkFee, 18, 8)} ${chain.nativeCurrency.symbol}` : "—"} />
              {preset?.memo && <Row k="Memo" v={preset.memo} />}
            </dl>
          </PanelBody>
        </Panel>

        <AnimatePresence mode="wait">
          {(phase === "review" || phase === "executing" || phase === "failed") && plan && (
            <motion.div key="steps" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <Panel>
                <PanelBody className="grid gap-4">
                  <div className="eyebrow">{plan.calls.length} wallet confirmation{plan.calls.length > 1 ? "s" : ""}</div>
                  <ol className="grid gap-2">
                    {plan.calls.map((c, i) => {
                      const done = i < hashes.length;
                      const active = phase === "executing" && (progress?.mode === "batch" || progress?.index === i);
                      const failed = phase === "failed" && failure?.failedIndex === i;
                      return (
                        <li key={i} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm", active ? "bg-white/[0.04]" : "bg-ink")}>
                          <span className="grid size-6 place-items-center rounded-full bg-steel text-[11px] text-silver">
                            {done ? <Check className="size-3.5 text-ok" /> : active ? <Loader2 className="size-3.5 animate-spin" /> : failed ? <CircleAlert className="size-3.5 text-bad" /> : i + 1}
                          </span>
                          <span className={cn("flex-1", done ? "text-silver" : "text-bone")}>{callLabel[c.kind]}</span>
                          {hashes[i] && <ExplorerLink tx={hashes[i]} chainId={chain.id} className="text-xs" />}
                          {active && progress?.phase === "awaiting-signature" && <span className="text-xs text-mist">confirm in wallet</span>}
                        </li>
                      );
                    })}
                  </ol>
                  {phase === "review" && (
                    <div className="flex gap-2">
                      <Button variant="ghost" onClick={() => (setPhase("edit"), setPlan(undefined))}>
                        Edit
                      </Button>
                      <Button className="flex-1" size="lg" onClick={execute}>
                        <Coins className="size-4" /> Send privately
                      </Button>
                    </div>
                  )}
                  {phase === "failed" && failure && (
                    <div className="grid gap-3">
                      <Notice tone="bad" title="Payment did not complete">
                        {failure.message}
                      </Notice>
                      {failure.completed.length > 0 && (
                        <Notice tone="warn" title="Funds were delivered but not announced">
                          Give the recipient this receipt so they can collect: <CopyButton value={receiptLink} label="Copy receipt" className="mt-2" />
                        </Notice>
                      )}
                      <Button variant="secondary" onClick={() => (setPhase("edit"), setPlan(undefined), setHashes([]))}>
                        Start over
                      </Button>
                    </div>
                  )}
                </PanelBody>
              </Panel>
            </motion.div>
          )}
        </AnimatePresence>

        <Panel>
          <PanelBody className="text-xs leading-relaxed text-mist">
            <span className="text-silver">What observers see:</span> your wallet sent {symbol ?? "funds"} to an address with no history, and posted an announcement. They cannot tell who it belongs to. Your own address and the amount remain public.
          </PanelBody>
        </Panel>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-mist">{k}</dt>
      <dd className="min-w-0 truncate text-right text-bone">{v}</dd>
    </div>
  );
}

export type { Address };
