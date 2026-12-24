"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { decodeEventLog, isAddress, parseEther, type Address } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { launchpadAbi } from "@stockpot/abi";
import { contracts, deployed } from "@/lib/config";
import { useFees } from "@/lib/hooks";
import { CATEGORIES, encodeMetadata } from "@/lib/metadata";
import { ConnectButton } from "@/components/connect";

const DAY = 86_400;

export default function LaunchPage() {
  const router = useRouter();
  const { address, isConnected } = useAccount();
  const client = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const { feeBps, split } = useFees();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [website, setWebsite] = useState("");
  const [docs, setDocs] = useState("");
  const [x, setX] = useState("");
  const [treasury, setTreasury] = useState("");
  const [teamPct, setTeamPct] = useState(5);
  const [teamWallet, setTeamWallet] = useState("");
  const [cliffMonths, setCliffMonths] = useState(3);
  const [vestMonths, setVestMonths] = useState(12);
  const [initialBuy, setInitialBuy] = useState("");
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "error"; msg?: string }>({ kind: "idle" });

  const errors = useMemo(() => {
    const e: string[] = [];
    if (!name.trim()) e.push("Name is required");
    if (!/^[A-Z0-9]{2,10}$/.test(symbol)) e.push("Ticker: 2–10 letters or digits");
    if (description.trim().length < 40) e.push("Describe the product (at least 40 characters)");
    if (!isAddress(treasury || (address ?? ""))) e.push("Treasury must be a valid address");
    if (teamPct > 0 && !isAddress(teamWallet || (address ?? ""))) e.push("Team wallet must be a valid address");
    if (teamPct > 0 && vestMonths < 6) e.push("Team vesting must last at least 6 months");
    if (cliffMonths > vestMonths) e.push("Cliff can't be longer than vesting");
    if (initialBuy && !(Number(initialBuy) >= 0)) e.push("Initial buy must be a number");
    return e;
  }, [name, symbol, description, treasury, teamPct, teamWallet, vestMonths, cliffMonths, initialBuy, address]);

  async function submit() {
    if (!contracts.launchpad || !client || errors.length) return;
    setStatus({ kind: "busy", msg: "Confirm in your wallet…" });
    try {
      const treasuryAddr = (treasury || address) as Address;
      const params = {
        name: name.trim(),
        symbol,
        metadataURI: encodeMetadata({ description: description.trim(), category, website, docs, x }),
        treasury: treasuryAddr,
        teamBps: teamPct * 100,
        teamBeneficiary: (teamPct > 0 ? teamWallet || address : treasuryAddr) as Address,
        teamCliff: BigInt(Math.round(cliffMonths * 30 * DAY)),
        teamDuration: BigInt(Math.round(vestMonths * 30 * DAY)),
      };
      const hash = await writeContractAsync({
        address: contracts.launchpad,
        abi: launchpadAbi,
        functionName: "launch",
        args: [params, 0n],
        value: initialBuy ? parseEther(initialBuy) : 0n,
      });
      setStatus({ kind: "busy", msg: "Launching on-chain…" });
      const receipt = await client.waitForTransactionReceipt({ hash });
      for (const log of receipt.logs) {
        try {
          const ev = decodeEventLog({ abi: launchpadAbi, data: log.data, topics: log.topics });
          if (ev.eventName === "TokenLaunched") {
            router.push(`/token?address=${ev.args.token}`);
            return;
          }
        } catch {
          /* not a launchpad event */
        }
      }
      setStatus({ kind: "error", msg: "Launched, but the TokenLaunched event wasn't found in the receipt." });
    } catch (err) {
      setStatus({ kind: "error", msg: (err as { shortMessage?: string }).shortMessage ?? (err as Error).message });
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-5 py-12">
      <h1 className="text-4xl font-extrabold tracking-tight">Launch your token</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Fixed supply of 1,000,000,000. 80% sells on the bonding curve, 20% becomes locked DEX liquidity at graduation, and an
        optional team allocation of up to 10% is carved out of the curve and vested on-chain.
      </p>

      {!deployed && (
        <div className="mt-6 rounded-xl border border-gold bg-gold-soft px-4 py-3 text-sm">
          <strong>Launching isn&apos;t open yet.</strong> The Stockpot contracts are not on Robinhood Chain mainnet yet. Follow @Spot_hood for the opening announcement. You can look through the form now; the launch button turns on once the contracts are live.
        </div>
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          <Section title="Project">
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <Field label="Name"><input className={input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Relay Network" /></Field>
              <Field label="Ticker"><input className={`${input} font-mono uppercase`} value={symbol} maxLength={10} onChange={(e) => setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="RELAY" /></Field>
            </div>
            <Field label="What does it do?" hint="Holders see this on the token page. Be specific about the utility.">
              <textarea className={`${input} min-h-28`} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} placeholder="Relay is a payments API for onchain merchants. $RELAY is used for fee discounts and staking for priority settlement." />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Category">
                <select className={input} value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Website"><input className={input} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" /></Field>
              <Field label="Docs"><input className={input} value={docs} onChange={(e) => setDocs(e.target.value)} placeholder="https://" /></Field>
              <Field label="X / Twitter"><input className={input} value={x} onChange={(e) => setX(e.target.value)} placeholder="https://x.com/…" /></Field>
            </div>
          </Section>

          <Section title="Holder rewards: ZEC, paid privately" subtitle="Nothing to pick. Every Stockpot token rewards its holders the same way.">
            <ol className="space-y-3 text-sm leading-relaxed">
              {[
                ["Fees fill the pot", `${split.holders / 100}% of every ${feeBps / 100}% trading fee goes into your token's pot, in ETH.`],
                ["Every hour, the pot pays out in ZEC", "The pot is converted to ZEC and split across your top 100 holders, weighted by the lowest balance each one held during the hour."],
                ["Paid to shielded addresses", "Holders add a shielded Zcash address on the Rewards page. Each payment is a shielded Zcash transaction, so its recipient and amount don't appear on a public ledger."],
              ].map(([t, b], i) => (
                <li key={t} className="flex gap-3">
                  <span className="mt-0.5 font-mono text-xs font-bold text-gold">0{i + 1}</span>
                  <span>
                    <span className="font-semibold">{t}.</span> <span className="text-muted">{b}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Section>

          <Section title="Treasury & team" subtitle={`The treasury receives ${split.treasury / 100}% of every trading fee.`}>
            <Field label="Treasury address" hint="Use a multisig. Defaults to your connected wallet.">
              <input className={`${input} font-mono`} value={treasury} onChange={(e) => setTreasury(e.target.value.trim())} placeholder={address ?? "0x…"} />
            </Field>
            <Field label={`Team allocation: ${teamPct}% of supply`}>
              <input type="range" min={0} max={10} value={teamPct} onChange={(e) => setTeamPct(Number(e.target.value))} className="w-full accent-[var(--color-pot)]" />
            </Field>
            {teamPct > 0 && (
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Team wallet"><input className={`${input} font-mono`} value={teamWallet} onChange={(e) => setTeamWallet(e.target.value.trim())} placeholder={address ?? "0x…"} /></Field>
                <Field label="Cliff (months)"><input type="number" min={0} className={input} value={cliffMonths} onChange={(e) => setCliffMonths(Number(e.target.value))} /></Field>
                <Field label="Vesting (months, min 6)"><input type="number" min={6} className={input} value={vestMonths} onChange={(e) => setVestMonths(Number(e.target.value))} /></Field>
              </div>
            )}
          </Section>

          <Section title="Initial buy" subtitle="Optional. Buy from the curve in the same transaction so nobody front-runs your launch.">
            <Field label="ETH"><input className={`${input} font-mono`} inputMode="decimal" value={initialBuy} onChange={(e) => setInitialBuy(e.target.value)} placeholder="0.0" /></Field>
          </Section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-line bg-card p-5">
            <div className="font-mono text-xs text-muted">PREVIEW</div>
            <div className="mt-2 text-xl font-bold">{name || "Your project"}</div>
            <div className="font-mono text-sm text-muted">${symbol || "TICKER"}</div>
            <dl className="mt-5 space-y-2 text-sm">
              <Row k="Trading fee" v={`${feeBps / 100}%`} />
              <Row k="→ holders' pot" v={`${split.holders / 100}%`} />
              <Row k="→ your treasury" v={`${split.treasury / 100}%`} />
              <Row k="Team allocation" v={teamPct ? `${teamPct}% · ${cliffMonths}m cliff · ${vestMonths}m` : "none"} />
              <Row k="Holder rewards" v="ZEC · shielded" />
              <Row k="Payouts" v="hourly · top 100" />
            </dl>
            {errors.length > 0 && (
              <ul className="mt-5 space-y-1 text-xs text-down">
                {errors.map((e) => <li key={e}>• {e}</li>)}
              </ul>
            )}
            <div className="mt-5">
              {isConnected ? (
                <button
                  onClick={submit}
                  disabled={!deployed || errors.length > 0 || status.kind === "busy"}
                  className="w-full rounded-full bg-pot py-3 font-semibold text-white disabled:opacity-40"
                >
                  {status.kind === "busy" ? status.msg : "Launch token"}
                </button>
              ) : (
                <div className="flex justify-center"><ConnectButton /></div>
              )}
              {status.kind === "error" && <p className="mt-3 break-words text-xs text-down">{status.msg}</p>}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

const input = "w-full rounded-xl border border-line bg-card px-3.5 py-2.5 text-sm placeholder:text-muted/60";

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card/60 p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-mono">{v}</dd>
    </div>
  );
}
