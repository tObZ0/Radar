"use client";
import { useState } from "react";
import { createNote, encodeNote, decodeNote, shieldedPoolAbi } from "@nocturne/sdk";
import { useQueryClient } from "@tanstack/react-query";
import { PageHeader, Card, CardHeader, Button, Badge, Notice, Field, Input, Copy, Skeleton, Empty, cx } from "@/components/ui";
import { RequireDeployment, RequireVault } from "@/components/gates";
import { usePools } from "@/lib/launches";
import { useVault, useWallet } from "@/lib/providers";
import { publicClient } from "@/lib/client";
import { config, txUrl } from "@/lib/config";
import { hype, relative, short } from "@/lib/format";
import { readiness, useNoteStatus } from "@/lib/notes";
import type { StoredNote } from "@/lib/vault";

export default function FundPage() {
  return (
    <>
      <PageHeader
        eyebrow="Shielded funding"
        title="Fund a launch privately"
        description="Deposit a fixed-size note from any wallet. Later, a zero-knowledge proof spends it for a launch without revealing which deposit it was."
      />
      <RequireDeployment>
        <RequireVault purpose="Notes are bearer secrets: whoever holds a note can launch with it.">
          <FundInner />
        </RequireVault>
      </RequireDeployment>
    </>
  );
}

function FundInner() {
  const pools = usePools();
  const vault = useVault();
  const wallet = useWallet();
  const qc = useQueryClient();
  const [sel, setSel] = useState(1);
  const [pending, setPending] = useState<StoredNote | null>(null);
  const [backedUp, setBackedUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [importText, setImportText] = useState("");

  const pool = pools.data?.[sel];

  async function generate() {
    if (!pool) return;
    const note = createNote(config.chainId, pool.address, pool.denomination);
    const stored: StoredNote = {
      text: encodeNote(note),
      pool: pool.address,
      denomination: pool.denomination.toString(),
      commitment: note.commitment,
      createdAt: Date.now(),
    };
    await vault.update((d) => ({ ...d, notes: [stored, ...d.notes] }));
    setPending(stored);
    setBackedUp(false);
  }

  async function deposit() {
    if (!pending || !wallet.walletClient || !wallet.account) return;
    setErr(null);
    setBusy(true);
    try {
      await wallet.ensureChain();
      const args = [BigInt(pending.commitment)] as const;
      const value = BigInt(pending.denomination);
      await publicClient.simulateContract({ address: pending.pool as `0x${string}`, abi: shieldedPoolAbi, functionName: "deposit", args, value, account: wallet.account });
      const hash = await wallet.walletClient.writeContract({
        address: pending.pool as `0x${string}`,
        abi: shieldedPoolAbi,
        functionName: "deposit",
        args,
        value,
        account: wallet.account,
        chain: wallet.walletClient.chain,
      });
      await vault.update((d) => ({ ...d, notes: d.notes.map((n) => (n.commitment === pending.commitment ? { ...n, depositTx: hash } : n)) }));
      const r = await publicClient.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error("Deposit reverted");
      await vault.update((d) => ({ ...d, notes: d.notes.map((n) => (n.commitment === pending.commitment ? { ...n, depositedAt: Math.floor(Date.now() / 1000) } : n)) }));
      setPending(null);
      qc.invalidateQueries();
    } catch (e) {
      setErr((e as { shortMessage?: string }).shortMessage ?? (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function download(n: StoredNote) {
    const blob = new Blob([n.text + "\n"], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `note-${n.commitment.slice(0, 8)}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
    setBackedUp(true);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader title="1 · Choose a note size" subtitle="Every deposit in a pool is the same size, so amounts can't link a deposit to a launch. Bigger pools give you a bigger anonymity set." />
          <div className="grid gap-3 sm:grid-cols-3">
            {pools.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
            {pools.data?.map((p, i) => (
              <button
                key={p.address}
                onClick={() => setSel(i)}
                className={cx(
                  "rounded-xl border p-4 text-left transition-all duration-200 ease-soft",
                  sel === i ? "border-violet-500/60 bg-violet-500/[0.07] shadow-focus" : "border-line-strong bg-ink-900 hover:border-white/20",
                )}
              >
                <div className="text-[18px] font-semibold tabular-nums text-fg">{hype(p.denomination, 2)}</div>
                <div className="mt-2 text-[12px] text-fg-muted">{p.size.toString()} deposits</div>
                <div className="text-[12px] text-fg-faint">{hype(p.balance, 2)} shielded</div>
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="2 · Generate and back up the note" subtitle="The note is generated in this browser and stored in your encrypted vault. Download a copy before depositing." />
          {!pending ? (
            <Button onClick={generate} disabled={!pool}>
              Generate {pool ? hype(pool.denomination, 2) : ""} note
            </Button>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-line-strong bg-ink-950 p-3">
                <div className="mb-1.5 text-[11px] uppercase tracking-wider text-fg-faint">Secret note: never share</div>
                <div className="break-all font-mono text-[12px] leading-relaxed text-fg">{pending.text}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => download(pending)}>Download backup</Button>
                <Button variant="ghost" size="sm" onClick={() => { navigator.clipboard?.writeText(pending.text).catch(() => undefined); setBackedUp(true); }}>Copy</Button>
              </div>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="3 · Deposit from any wallet" subtitle="This transaction is public and links your wallet to a deposit, but not to which launch it later funds." />
          {!config.relayerUrl ? (
            <Notice tone="violet" title="Deposits open with the public relayer">
              The contracts are live on Elysium mainnet, but the relayer that submits launches isn&apos;t running yet. Notes can only be spent on a launch, so
              deposits stay paused until it is, to keep funds from waiting with nowhere to go.
            </Notice>
          ) : !wallet.account ? (
            <Notice>Connect the wallet you want to fund from.</Notice>
          ) : (
            <div className="space-y-4">
              <div className="text-[13px] text-fg-muted">
                Depositing from <span className="font-mono text-fg">{short(wallet.account)}</span>
              </div>
              <Button onClick={deposit} loading={busy} disabled={!pending || !backedUp}>
                Deposit {pending ? hype(BigInt(pending.denomination), 2) : ""}
              </Button>
              {pending && !backedUp && <div className="text-[12px] text-fg-faint">Back up the note first.</div>}
              {err && <Notice tone="bad">{err}</Notice>}
            </div>
          )}
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Your notes" subtitle="Stored encrypted in this browser. Status is read from public chain data." />
          {vault.data?.notes.length ? (
            <div className="space-y-2.5">
              {vault.data.notes.map((n) => (
                <NoteRow key={n.commitment} n={n} minAge={vault.data!.prefs.minDepositAgeHours} />
              ))}
            </div>
          ) : (
            <Empty title="No notes yet">Generate a note to get started.</Empty>
          )}
        </Card>
        <Card>
          <CardHeader title="Import a note" subtitle="Restore a note from a backup." />
          <div className="space-y-3">
            <Input placeholder="nocturne-note-v1:…" value={importText} onChange={(e) => setImportText(e.target.value)} />
            <Button
              variant="secondary"
              size="sm"
              disabled={!importText}
              onClick={async () => {
                try {
                  const n = decodeNote(importText);
                  await vault.update((d) => d.notes.some((x) => x.commitment === n.commitment) ? d : {
                    ...d,
                    notes: [{ text: importText.trim(), pool: n.pool, denomination: n.denomination, commitment: n.commitment, createdAt: Date.now() }, ...d.notes],
                  });
                  setImportText("");
                } catch (e) {
                  setErr((e as Error).message);
                }
              }}
            >
              Import
            </Button>
          </div>
        </Card>
        <Notice tone="violet" title="Timing matters">
          Don&apos;t launch right after depositing. Wait for other deposits to land after yours and for time to pass. Fund from a wallet that isn&apos;t publicly tied
          to you if you can. The pool hides <em>which</em> deposit was spent, not that you deposited.
        </Notice>
      </div>
    </div>
  );
}

function NoteRow({ n, minAge }: { n: StoredNote; minAge: number }) {
  const st = useNoteStatus(n);
  const r = readiness(st.data, minAge);
  const url = n.depositTx ? txUrl(n.depositTx) : null;
  return (
    <div className="rounded-xl border border-line bg-ink-900 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[14px] font-medium tabular-nums text-fg">{hype(BigInt(n.denomination), 2)}</div>
        {st.data?.spent ? <Badge>Spent</Badge> : !st.data?.deposited ? <Badge tone="warn">Not deposited</Badge> : r.ready ? <Badge tone="ok" dot>Ready</Badge> : <Badge tone="violet">Mixing</Badge>}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-fg-faint">
        <Copy value={n.commitment} display={`commitment ${n.commitment.slice(0, 10)}…`} />
        {st.data?.deposited && <span>{st.data.laterDeposits.toString()} later deposits</span>}
        {st.data?.depositedAt && <span>deposited {relative(st.data.depositedAt)}</span>}
        {url && <a href={url} target="_blank" rel="noreferrer noopener" className="hover:text-violet-300">deposit tx ↗</a>}
      </div>
      {st.data?.deposited && !st.data.spent && !r.ready && r.reasons.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[12px] text-warn/90">
          {r.reasons.map((x) => <li key={x}>· {x}</li>)}
        </ul>
      )}
    </div>
  );
}
