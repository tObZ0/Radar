"use client";

import { useState } from "react";
import Link from "next/link";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { registryAbi } from "@stockpot/abi";
import { bytesToHex, checkShieldedAddress, hexToBytes, sealShieldedAddress } from "@stockpot/abi/shielded";
import { contracts, zcashNetwork } from "@/lib/config";
import { useShieldedRegistration } from "@/lib/hooks";
import { ConnectButton } from "@/components/connect";

export default function RewardsPage() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-12">
      <h1 className="text-4xl font-extrabold tracking-tight">Your ZEC rewards</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Every Stockpot token pays its loyal holders in ZEC, every hour. Rewards are sent as shielded Zcash payments, so who
        receives them and how much doesn&apos;t appear on a public ledger. Add a shielded Zcash address once and it is used for
        every token you hold.
      </p>

      <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <AddressForm />
          <HowItWorks />
        </div>
        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <Safety />
        </aside>
      </div>
    </div>
  );
}

function AddressForm() {
  const { isConnected } = useAccount();
  const client = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const reg = useShieldedRegistration();
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error" | "busy"; text: string }>();
  const check = value.trim() ? checkShieldedAddress(value, zcashNetwork) : undefined;

  if (!contracts.registry) {
    return (
      <Card title="Shielded address">
        <p className="text-sm text-muted">
          The shielded address registry isn&apos;t deployed for this site yet, so addresses can&apos;t be added. Rewards that holders
          earn in the meantime are kept on record and paid once they add an address.
        </p>
      </Card>
    );
  }
  if (!isConnected) {
    return (
      <Card title="Shielded address">
        <p className="text-sm text-muted">Connect the wallet that holds your tokens. Your address is linked to that wallet.</p>
        <div className="mt-4"><ConnectButton /></div>
      </Card>
    );
  }

  async function save() {
    if (!check?.ok || !reg.deskKey || !reg.address || !client) return;
    setMsg({ kind: "busy", text: "Encrypting in your browser…" });
    try {
      const sealed = await sealShieldedAddress(check.address, hexToBytes(reg.deskKey), reg.address);
      setMsg({ kind: "busy", text: "Confirm in your wallet…" });
      const hash = await writeContractAsync({ address: contracts.registry!, abi: registryAbi, functionName: "setShieldedAddress", args: [bytesToHex(sealed)] });
      setMsg({ kind: "busy", text: "Saving on-chain…" });
      const r = await client.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error("Transaction reverted.");
      setValue("");
      setMsg({ kind: "ok", text: "Saved. Your ZEC rewards will be paid to this address." });
      void reg.refetch();
    } catch (err) {
      setMsg({ kind: "error", text: (err as { shortMessage?: string }).shortMessage ?? (err as Error).message });
    }
  }

  async function remove() {
    if (!client) return;
    setMsg({ kind: "busy", text: "Confirm in your wallet…" });
    try {
      const hash = await writeContractAsync({ address: contracts.registry!, abi: registryAbi, functionName: "clearShieldedAddress" });
      await client.waitForTransactionReceipt({ hash });
      setMsg({ kind: "ok", text: "Removed. Rewards you earn are held until you add an address again." });
      void reg.refetch();
    } catch (err) {
      setMsg({ kind: "error", text: (err as { shortMessage?: string }).shortMessage ?? (err as Error).message });
    }
  }

  return (
    <Card title="Shielded address">
      <div className="mb-4 rounded-xl bg-paper px-4 py-3 text-sm">
        {reg.isLoading ? (
          <span className="text-muted">Checking…</span>
        ) : reg.registered && !reg.stale ? (
          <span><span className="font-semibold text-up">On file.</span> <span className="text-muted">Added {new Date(Number(reg.updatedAt) * 1000).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}. Entering a new address replaces it.</span></span>
        ) : reg.stale ? (
          <span><span className="font-semibold text-down">Please re-enter.</span> <span className="text-muted">The payout desk rotated its encryption key.</span></span>
        ) : (
          <span><span className="font-semibold">No address yet.</span> <span className="text-muted">Rewards you earn are held for you until you add one.</span></span>
        )}
      </div>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Zcash shielded address{zcashNetwork === "test" ? " (testnet)" : ""}</span>
        <textarea
          value={value}
          onChange={(e) => { setValue(e.target.value); setMsg(undefined); }}
          rows={3}
          spellCheck={false}
          autoComplete="off"
          placeholder={zcashNetwork === "test" ? "utest1… or ztestsapling1…" : "u1… or zs1…"}
          className="w-full break-all rounded-xl border border-line bg-card px-3.5 py-2.5 font-mono text-sm placeholder:text-muted/60"
        />
        <span className="mt-1 block text-xs text-muted">
          Copy the <b>receiving</b> address from a Zcash wallet that supports shielded addresses. A Unified Address (starts with{" "}
          <span className="font-mono">{zcashNetwork === "test" ? "utest1" : "u1"}</span>) or Sapling address (starts with{" "}
          <span className="font-mono">{zcashNetwork === "test" ? "ztestsapling1" : "zs1"}</span>) works. Transparent addresses
          (<span className="font-mono">t1…</span>, <span className="font-mono">t3…</span>) are refused, because payments to them are public.
        </span>
      </label>
      {check && (
        <p className={`mt-2 text-xs ${check.ok ? "text-up" : "text-down"}`}>
          {check.ok ? `Looks good: ${check.kind === "unified" ? "Unified" : "Sapling"} shielded address.` : check.reason}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          onClick={save}
          disabled={!check?.ok || !reg.deskKey || msg?.kind === "busy"}
          className="rounded-full bg-pot px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          {msg?.kind === "busy" ? msg.text : reg.registered ? "Replace address" : "Save address"}
        </button>
        {reg.registered && (
          <button onClick={remove} disabled={msg?.kind === "busy"} className="text-sm font-semibold text-muted hover:text-down disabled:opacity-40">
            Remove
          </button>
        )}
      </div>
      {!reg.deskKey && !reg.isLoading && <p className="mt-3 text-xs text-down">The payout desk hasn&apos;t published its encryption key yet, so addresses can&apos;t be saved.</p>}
      {msg && msg.kind !== "busy" && <p className={`mt-3 break-words text-sm ${msg.kind === "ok" ? "text-up" : "text-down"}`}>{msg.text}</p>}
    </Card>
  );
}

function Safety() {
  return (
    <div className="rounded-2xl border border-pot bg-pot-soft p-5 text-sm">
      <div className="font-bold text-pot">Stockpot never asks for your seed phrase or private key</div>
      <p className="mt-2 leading-relaxed">
        To receive ZEC you only need a <b>receiving address</b>. No one from Stockpot will ever ask for your recovery phrase,
        spending key, viewing key or private key, on this site, in DMs or anywhere else. Anyone who asks is trying to steal
        your funds.
      </p>
      <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-muted">
        <li>• Your address is encrypted in your browser before it leaves this page. Only the payout desk can read it.</li>
        <li>• Saving it is a normal transaction from your wallet. It never moves your tokens.</li>
        <li>• You can replace or remove it at any time.</li>
      </ul>
    </div>
  );
}

function HowItWorks() {
  const steps = [
    ["Hold", "Hold a Stockpot token. Each hour the top 100 holders by lowest balance held over the hour qualify, so steady holding counts."],
    ["The pot settles", "The round's pot (half of every 1% trading fee) is settled on Robinhood Chain to the ZEC payout desk. Only the round total, the number of holders and a commitment to the split are published."],
    ["ZEC is paid, shielded", "The desk converts the pot to ZEC and pays each holder's share to their shielded address. The Zcash payment hides who receives it and how much."],
    ["Receipt on-chain", "The desk posts a receipt per round: total ZEC paid and a commitment to the payments, never per-holder details."],
  ];
  return (
    <Card title="How ZEC rewards are paid">
      <ol className="space-y-3 text-sm leading-relaxed">
        {steps.map(([t, b], i) => (
          <li key={t} className="flex gap-3">
            <span className="mt-0.5 font-mono text-xs font-bold text-gold">0{i + 1}</span>
            <span><span className="font-semibold">{t}.</span> <span className="text-muted">{b}</span></span>
          </li>
        ))}
      </ol>
      <div className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-muted">
        <p>
          <b className="text-ink">What stays private, and what doesn&apos;t.</b> Robinhood Chain is public, so token balances and
          each round&apos;s total are visible, and someone could estimate a holder&apos;s share from them. What is private is the ZEC
          payment itself and the link between your wallet and your Zcash address. The payout desk holds the round&apos;s funds
          between settlement and payment and is operated by Stockpot.
        </p>
        <p className="mt-2">
          Small rewards are held until they add up to a payment worth sending. ZEC amounts use the exchange rate at payment
          time. See <Link href="/#why" className="underline">why Stockpot pays in ZEC</Link>.
        </p>
      </div>
    </Card>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card/60 p-6">
      <h2 className="mb-4 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}
