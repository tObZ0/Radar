"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAccount, useEstimateGas, useGasPrice, useReadContract, useWriteContract } from "wagmi";
import { encodeFunctionData, formatEther, formatUnits, getAddress, isAddress, parseEventLogs, parseUnits, zeroAddress, type Address } from "viem";
import { Check, ChevronLeft, ChevronRight, ImagePlus, Download, AlertTriangle, Rocket } from "lucide-react";
import { Badge, Button, Card, CardHeader, Field, Input, Segmented, Stat, TokenMark } from "@/components/ui";
import { Donut } from "@/components/charts";
import { GateButton } from "@/components/wallet";
import { launchFactoryAbi } from "@/lib/abi";
import { AUDITED, LAUNCH_FACTORY } from "@/lib/contracts";
import { IS_MAINNET, LAUNCH_CHAIN } from "@/lib/chains";
import { QUOTE_ASSETS, addressOf, selectable } from "@/lib/assets";
import { buildTree } from "@/lib/merkle";
import { useTx } from "@/lib/tx";
import { cn, fmt } from "@/lib/format";

const STEPS = ["Project", "Token", "Sale", "Liquidity", "Review"] as const;

type Form = {
  projectName: string; tokenName: string; symbol: string; description: string; website: string; twitter: string; telegram: string;
  totalSupply: string; decimals: string; creatorPct: string; treasuryPct: string; treasury: string; community: string; creatorCliffDays: string; creatorVestDays: string;
  saleType: "public" | "private"; whitelist: string; price: string; minC: string; maxC: string; softCap: string; hardCap: string; start: string; durationDays: string; tgePct: string; vestDays: string;
  quote: string; liquidityPct: string; lockDays: string; pool: "v2";
};

function defaultStart() {
  const d = new Date(Date.now() + 2 * 86_400_000);
  d.setMinutes(0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const INIT: Form = {
  projectName: "", tokenName: "", symbol: "", description: "", website: "", twitter: "", telegram: "",
  totalSupply: "1000000000", decimals: "18", creatorPct: "15", treasuryPct: "15", treasury: "", community: "", creatorCliffDays: "30", creatorVestDays: "365",
  saleType: "public", whitelist: "", price: "0.0001", minC: "1", maxC: "500", softCap: "4000", hardCap: "10000", start: defaultStart(), durationDays: "5", tgePct: "25", vestDays: "90",
  quote: "HYPE", liquidityPct: "60", lockDays: "180", pool: "v2",
};

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

export default function CreatePage() {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(INIT);
  const [logo, setLogo] = useState<string>();
  const [touched, setTouched] = useState<Record<number, boolean>>({});
  const [confirm, setConfirm] = useState(false);
  const [deployed, setDeployed] = useState<{ sale: Address; token: Address }>();
  const fileRef = useRef<HTMLInputElement>(null);
  const { address } = useAccount();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const treasury = f.treasury || address || "";
  const community = f.community || address || "";

  const wl = useMemo(() => {
    const raw = f.whitelist.split(/[\s,;]+/).filter(Boolean);
    const bad = raw.filter((a) => !isAddress(a));
    const good = Array.from(new Set(raw.filter((a) => isAddress(a)).map((a) => getAddress(a))));
    return { good, bad, tree: good.length ? buildTree(good) : undefined };
  }, [f.whitelist]);

  const { data: indexBpsRaw } = useReadContract({ address: LAUNCH_FACTORY, abi: launchFactoryAbi, functionName: "indexBps", chainId: LAUNCH_CHAIN.id, query: { enabled: Boolean(LAUNCH_FACTORY) } });
  const indexPct = indexBpsRaw !== undefined ? Number(indexBpsRaw) / 100 : 0;
  const c = useMemo(() => {
    const supply = num(f.totalSupply), price = num(f.price), hard = num(f.hardCap), liq = num(f.liquidityPct) / 100;
    const saleTokens = hard / price, lpTokens = saleTokens * liq;
    const creator = (supply * num(f.creatorPct)) / 100, treas = (supply * num(f.treasuryPct)) / 100;
    const index = (supply * indexPct) / 100;
    const comm = supply - saleTokens - lpTokens - creator - treas - index;
    return { supply, saleTokens, lpTokens, creator, treas, index, comm, fdv: supply * price };
  }, [f, indexPct]);

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    // step 0
    if (!f.projectName.trim()) e.projectName = "Required";
    if (!f.tokenName.trim()) e.tokenName = "Required";
    if (!/^[A-Z0-9]{2,11}$/.test(f.symbol)) e.symbol = "2–11 uppercase letters or digits";
    if (f.description.trim().length < 20) e.description = "At least 20 characters";
    for (const k of ["website", "twitter", "telegram"] as const) if (f[k] && !/^https:\/\/\S+\.\S+/.test(f[k])) e[k] = "Must be an https:// URL";
    // step 1
    if (!(c.supply > 0) || c.supply > 1e15) e.totalSupply = "Between 1 and 1e15";
    const d = num(f.decimals); if (!Number.isInteger(d) || d < 0 || d > 18) e.decimals = "0–18";
    if (!(num(f.creatorPct) >= 0 && num(f.creatorPct) <= 50)) e.creatorPct = "0–50%";
    if (!(num(f.treasuryPct) >= 0 && num(f.treasuryPct) <= 50)) e.treasuryPct = "0–50%";
    if (treasury && !isAddress(treasury)) e.treasury = "Invalid address"; if (!treasury) e.treasury = "Connect a wallet or enter an address";
    if (community && !isAddress(community)) e.community = "Invalid address"; if (!community) e.community = "Connect a wallet or enter an address";
    if (!(num(f.creatorVestDays) >= 1)) e.creatorVestDays = "At least 1 day";
    if (!(num(f.creatorCliffDays) >= 0) || num(f.creatorCliffDays) > num(f.creatorVestDays)) e.creatorCliffDays = "Must not exceed vesting";
    // step 2
    if (!(num(f.price) > 0)) e.price = "Must be > 0";
    if (!(num(f.hardCap) > 0)) e.hardCap = "Must be > 0";
    if (!(num(f.softCap) > 0) || num(f.softCap) > num(f.hardCap)) e.softCap = "Must be > 0 and ≤ hard cap";
    if (!(num(f.minC) >= 0)) e.minC = "Must be ≥ 0";
    if (!(num(f.maxC) > 0) || num(f.maxC) < num(f.minC)) e.maxC = "Must be ≥ minimum";
    if (!f.start || new Date(f.start).getTime() < Date.now() + 5 * 60_000) e.start = "Must be at least 5 minutes from now";
    if (!(num(f.durationDays) >= 1 && num(f.durationDays) <= 30)) e.durationDays = "1–30 days";
    if (!(num(f.tgePct) >= 0 && num(f.tgePct) <= 100)) e.tgePct = "0–100%";
    if (!(num(f.vestDays) >= 0)) e.vestDays = "Must be ≥ 0";
    if (f.saleType === "private" && !wl.good.length) e.whitelist = "Add at least one address";
    if (f.saleType === "private" && wl.bad.length) e.whitelist = `${wl.bad.length} invalid address(es)`;
    // step 3
    if (!(num(f.liquidityPct) >= 50 && num(f.liquidityPct) <= 100)) e.liquidityPct = "50–100%";
    if (!(num(f.lockDays) >= 30)) e.lockDays = "Minimum 30 days";
    if (!selectable(QUOTE_ASSETS.find((a) => a.symbol === f.quote)!)) e.quote = "Asset not verified";
    if (c.comm < 0) e.allocation = "Sale + liquidity + creator + treasury exceed total supply. Lower the hard cap, raise the price, or reduce allocations.";
    return e;
  }, [f, c, wl, treasury, community]);

  const capQuote = QUOTE_ASSETS.find((a) => a.symbol === f.quote)!;
  const { data: capRaw } = useReadContract({ address: LAUNCH_FACTORY, abi: launchFactoryAbi, functionName: "maxHardCap", args: [(addressOf(capQuote) ?? zeroAddress) as Address], chainId: LAUNCH_CHAIN.id, query: { enabled: Boolean(LAUNCH_FACTORY) } });
  const platformCap = capRaw ? Number(formatUnits(capRaw as bigint, capQuote.decimals)) : 0;
  const capError = platformCap > 0 && num(f.hardCap) > platformCap ? `Platform limit is ${fmt(platformCap)} ${f.quote} per sale` : undefined;
  const STEP_FIELDS: string[][] = [
    ["projectName", "tokenName", "symbol", "description", "website", "twitter", "telegram"],
    ["totalSupply", "decimals", "creatorPct", "treasuryPct", "treasury", "community", "creatorVestDays", "creatorCliffDays", "allocation"],
    ["price", "hardCap", "softCap", "minC", "maxC", "start", "durationDays", "tgePct", "vestDays", "whitelist", "allocation"],
    ["liquidityPct", "lockDays", "quote", "allocation"],
    [],
  ];
  const stepValid = (i: number) => STEP_FIELDS[i]!.every((k) => !errors[k]) && !(i === 2 && capError);
  const err = (k: string) => (touched[step] ? errors[k] : undefined);
  const next = () => { setTouched((t) => ({ ...t, [step]: true })); if (stepValid(step)) setStep((s) => s + 1); };

  // ---------- on-chain ----------
  const quoteAsset = QUOTE_ASSETS.find((a) => a.symbol === f.quote)!;
  const args = useMemo(() => {
    if ([0, 1, 2, 3].some((i) => !stepValid(i))) return undefined;
    try {
      const qd = quoteAsset.decimals, td = num(f.decimals);
      const start = BigInt(Math.floor(new Date(f.start).getTime() / 1000));
      return [
        { name: f.tokenName.trim(), symbol: f.symbol, decimals: td, totalSupply: parseUnits(f.totalSupply, td) },
        {
          quote: (addressOf(quoteAsset) ?? zeroAddress) as Address, price: parseUnits(f.price, qd), softCap: parseUnits(f.softCap, qd), hardCap: parseUnits(f.hardCap, qd),
          minContribution: parseUnits(f.minC, qd), maxContribution: parseUnits(f.maxC, qd), start, end: start + BigInt(Math.round(num(f.durationDays) * 86400)),
          merkleRoot: f.saleType === "private" && wl.tree ? wl.tree.root : (`0x${"0".repeat(64)}` as `0x${string}`),
          liquidityBps: Math.round(num(f.liquidityPct) * 100), lpLockDuration: BigInt(Math.round(num(f.lockDays) * 86400)),
          tgeBps: Math.round(num(f.tgePct) * 100), vestDuration: BigInt(Math.round(num(f.vestDays) * 86400)),
        },
        {
          creatorBps: Math.round(num(f.creatorPct) * 100), treasuryBps: Math.round(num(f.treasuryPct) * 100), treasury: treasury as Address, community: community as Address,
          creatorCliff: BigInt(Math.round(num(f.creatorCliffDays) * 86400)), creatorVesting: BigInt(Math.round(num(f.creatorVestDays) * 86400)),
        },
      ] as const;
    } catch { return undefined; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, errors, wl, treasury, community]);

  const { data: creationFee } = useReadContract({ address: LAUNCH_FACTORY, abi: launchFactoryAbi, functionName: "creationFee", chainId: LAUNCH_CHAIN.id, query: { enabled: Boolean(LAUNCH_FACTORY) } });
  const { data: feeBps } = useReadContract({ address: LAUNCH_FACTORY, abi: launchFactoryAbi, functionName: "feeBps", chainId: LAUNCH_CHAIN.id, query: { enabled: Boolean(LAUNCH_FACTORY) } });
  const { data: gas, error: gasErr } = useEstimateGas({
    chainId: LAUNCH_CHAIN.id, account: address, to: LAUNCH_FACTORY, value: (creationFee as bigint | undefined) ?? 0n,
    data: args && LAUNCH_FACTORY ? encodeFunctionData({ abi: launchFactoryAbi, functionName: "createLaunch", args }) : undefined,
    query: { enabled: Boolean(args && LAUNCH_FACTORY && address && step === 4) },
  });
  const { data: gasPrice } = useGasPrice({ chainId: LAUNCH_CHAIN.id, query: { enabled: step === 4 } });
  const { writeContractAsync } = useWriteContract();
  const { run, busy } = useTx();

  const deploy = async () => {
    if (!args || !LAUNCH_FACTORY) return;
    const rc = await run(`Deploy ${f.symbol} launch`, () => writeContractAsync({
      address: LAUNCH_FACTORY!, abi: launchFactoryAbi, functionName: "createLaunch", args, value: (creationFee as bigint | undefined) ?? 0n, chainId: LAUNCH_CHAIN.id,
    }));
    if (!rc) return;
    const ev = parseEventLogs({ abi: launchFactoryAbi, logs: rc.logs, eventName: "LaunchCreated" })[0];
    if (ev) setDeployed({ sale: ev.args.sale, token: ev.args.token });
  };

  const downloadProofs = () => {
    if (!wl.tree) return;
    const blob = new Blob([JSON.stringify({ root: wl.tree.root, proofs: wl.tree.proofs }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `${f.symbol || "launch"}-whitelist-proofs.json`; a.click();
  };

  if (deployed) return (
    <div className="mx-auto max-w-xl py-16">
      <Card className="p-8 text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-lime/15 text-lime"><Check className="size-6" /></div>
        <h1 className="mt-4 text-xl font-semibold">Launch deployed</h1>
        <p className="mt-2 text-sm text-muted">{f.tokenName} (${f.symbol}) and its sale contract are live on {LAUNCH_CHAIN.name}.</p>
        <div className="num mt-5 space-y-1 rounded-lg border border-line bg-bg p-3 text-left text-xs">
          <div><span className="text-muted">Token</span> {deployed.token}</div>
          <div><span className="text-muted">Sale</span> {deployed.sale}</div>
        </div>
        <div className="mt-6 flex justify-center gap-2">
          <Link href={`/launch/${deployed.sale}`}><Button variant="primary">View launch</Button></Link>
          {wl.tree && <Button onClick={downloadProofs}><Download className="size-4" />Whitelist proofs</Button>}
        </div>
      </Card>
    </div>
  );

  return (
    <div className="py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Create Launch</h1>
        <p className="mt-1 text-sm text-muted">Deploy a fixed-supply token and its sale contract in a single transaction.</p>
      </div>

      <ol className="mb-8 grid grid-cols-5 gap-2">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button disabled={i > step && !STEP_FIELDS.slice(0, i).every((_, j) => stepValid(j))} onClick={() => setStep(i)} className="group w-full text-left disabled:cursor-not-allowed">
              <div className={cn("h-0.5 rounded-full transition-colors", i <= step ? "bg-lime" : "bg-line")} />
              <div className={cn("mt-2 flex items-center gap-2 text-xs sm:text-sm", i === step ? "text-fg" : "text-muted")}>
                <span className={cn("num hidden size-5 place-items-center rounded-full border text-[10px] sm:grid", i < step ? "border-lime bg-lime text-black" : i === step ? "border-lime text-lime" : "border-line")}>{i < step ? <Check className="size-3" /> : i + 1}</span>
                {s}
              </div>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title={["Project information", "Token configuration", "Sale configuration", "Liquidity configuration", "Review & deploy"][step]} />
          <div className="space-y-5 p-5">
            {step === 0 && (
              <>
                <div className="flex items-center gap-4">
                  <button type="button" onClick={() => fileRef.current?.click()} className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-bg text-muted hover:border-lime/50 hover:text-lime">
                    {logo ? <img src={logo} alt="Logo preview" className="size-full object-cover" /> : <ImagePlus className="size-5" />}
                  </button>
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden"
                    onChange={(e) => { const file = e.target.files?.[0]; if (file && file.size < 1_000_000) setLogo(URL.createObjectURL(file)); }} />
                  <div className="text-xs text-muted"><div className="text-sm text-fg">Project logo</div>PNG, JPG, SVG or WebP under 1 MB. Square, 256px+ recommended. Stored with your listing metadata, not on-chain.</div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Project name" error={err("projectName")}><Input value={f.projectName} onChange={(e) => set("projectName", e.target.value)} placeholder="Halcyon Protocol" /></Field>
                  <Field label="Token name" error={err("tokenName")}><Input value={f.tokenName} onChange={(e) => set("tokenName", e.target.value)} placeholder="Halcyon" /></Field>
                  <Field label="Symbol" error={err("symbol")}><Input value={f.symbol} onChange={(e) => set("symbol", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="HAL" maxLength={11} /></Field>
                  <Field label="Website" error={err("website")}><Input value={f.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" /></Field>
                  <Field label="X / Twitter" error={err("twitter")}><Input value={f.twitter} onChange={(e) => set("twitter", e.target.value)} placeholder="https://x.com/…" /></Field>
                  <Field label="Telegram / Discord" error={err("telegram")}><Input value={f.telegram} onChange={(e) => set("telegram", e.target.value)} placeholder="https://t.me/…" /></Field>
                </div>
                <Field label="Description" error={err("description")} hint={`${f.description.length}/600`}>
                  <textarea value={f.description} maxLength={600} onChange={(e) => set("description", e.target.value)} rows={4}
                    className={cn("w-full rounded-lg border bg-bg px-3 py-2.5 text-sm outline-none placeholder:text-faint focus:border-lime/50", err("description") ? "border-danger/60" : "border-line")}
                    placeholder="What are you building, and why does it need a token?" />
                </Field>
              </>
            )}

            {step === 1 && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Total supply" error={err("totalSupply")}><Input inputMode="numeric" value={f.totalSupply} onChange={(e) => set("totalSupply", e.target.value.replace(/\D/g, ""))} suffix={f.symbol || "tokens"} /></Field>
                  <Field label="Decimals" error={err("decimals")} hint="18 is standard"><Input inputMode="numeric" value={f.decimals} onChange={(e) => set("decimals", e.target.value.replace(/\D/g, ""))} /></Field>
                  <Field label="Creator allocation" error={err("creatorPct")} hint="Vested on-chain via TokenVesting"><Input inputMode="decimal" value={f.creatorPct} onChange={(e) => set("creatorPct", e.target.value)} suffix="%" /></Field>
                  <Field label="Treasury allocation" error={err("treasuryPct")}><Input inputMode="decimal" value={f.treasuryPct} onChange={(e) => set("treasuryPct", e.target.value)} suffix="%" /></Field>
                  <Field label="Creator cliff" error={err("creatorCliffDays")}><Input inputMode="numeric" value={f.creatorCliffDays} onChange={(e) => set("creatorCliffDays", e.target.value)} suffix="days" /></Field>
                  <Field label="Creator vesting" error={err("creatorVestDays")}><Input inputMode="numeric" value={f.creatorVestDays} onChange={(e) => set("creatorVestDays", e.target.value)} suffix="days" /></Field>
                  <Field label="Treasury wallet" error={err("treasury")} hint={!f.treasury && address ? "Defaults to connected wallet" : undefined}><Input value={f.treasury} onChange={(e) => set("treasury", e.target.value.trim())} placeholder={address ?? "0x…"} /></Field>
                  <Field label="Community wallet" error={err("community")} hint="Receives the remaining supply"><Input value={f.community} onChange={(e) => set("community", e.target.value.trim())} placeholder={address ?? "0x…"} /></Field>
                </div>
                <AllocationTable c={c} symbol={f.symbol} error={touched[1] ? errors.allocation : undefined} />
              </>
            )}

            {step === 2 && (
              <>
                <Field label="Sale type">
                  <Segmented value={f.saleType} onChange={(v) => set("saleType", v)} options={[{ value: "public", label: "Public" }, { value: "private", label: "Private (whitelist)" }]} />
                </Field>
                {f.saleType === "private" && (
                  <Field label="Whitelisted addresses" error={err("whitelist")} hint={wl.tree ? `${wl.good.length} addresses · root ${wl.tree.root.slice(0, 18)}…` : "One per line or comma separated"}>
                    <textarea value={f.whitelist} onChange={(e) => set("whitelist", e.target.value)} rows={4} placeholder="0x…"
                      className="num w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-xs outline-none focus:border-lime/50" />
                  </Field>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Token price" error={err("price")}><Input inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value)} suffix={`${f.quote} / ${f.symbol || "token"}`} /></Field>
                  <Field label="Hard cap" error={err("hardCap") ?? (touched[2] ? capError : undefined)} hint={platformCap > 0 ? `Platform limit: ${fmt(platformCap)} ${f.quote}` : undefined}><Input inputMode="decimal" value={f.hardCap} onChange={(e) => set("hardCap", e.target.value)} suffix={f.quote} /></Field>
                  <Field label="Soft cap" error={err("softCap")} hint="Refunds are enabled if not reached"><Input inputMode="decimal" value={f.softCap} onChange={(e) => set("softCap", e.target.value)} suffix={f.quote} /></Field>
                  <Field label="Minimum contribution" error={err("minC")}><Input inputMode="decimal" value={f.minC} onChange={(e) => set("minC", e.target.value)} suffix={f.quote} /></Field>
                  <Field label="Maximum per wallet" error={err("maxC")}><Input inputMode="decimal" value={f.maxC} onChange={(e) => set("maxC", e.target.value)} suffix={f.quote} /></Field>
                  <Field label="Start (local time)" error={err("start")}><Input type="datetime-local" value={f.start} onChange={(e) => set("start", e.target.value)} /></Field>
                  <Field label="Duration" error={err("durationDays")}><Input inputMode="decimal" value={f.durationDays} onChange={(e) => set("durationDays", e.target.value)} suffix="days" /></Field>
                  <Field label="TGE unlock for buyers" error={err("tgePct")}><Input inputMode="decimal" value={f.tgePct} onChange={(e) => set("tgePct", e.target.value)} suffix="%" /></Field>
                  <Field label="Buyer vesting (linear)" error={err("vestDays")} hint="0 = fully unlocked at finalize"><Input inputMode="numeric" value={f.vestDays} onChange={(e) => set("vestDays", e.target.value)} suffix="days" /></Field>
                </div>
                {touched[2] && errors.allocation && <Warn>{errors.allocation}</Warn>}
              </>
            )}

            {step === 3 && (
              <>
                <Field label="Quote asset" error={err("quote")} hint="Only assets verified on the launch network can be selected.">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {QUOTE_ASSETS.map((a) => {
                      const ok = selectable(a);
                      return (
                        <button key={a.symbol} type="button" disabled={!ok} onClick={() => set("quote", a.symbol)}
                          className={cn("flex items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed",
                            f.quote === a.symbol ? "border-lime/60 bg-lime/[0.05]" : "border-line hover:border-line-strong", !ok && "opacity-55")}>
                          <TokenMark symbol={a.symbol} hue={a.hue} size={30} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-sm">{a.symbol}<Badge tone={a.status === "verified" ? "lime" : a.status === "pending" ? "warn" : "muted"}>{a.status === "verified" ? "Verified" : a.status === "pending" ? "Pending" : "Research"}</Badge></div>
                            <div className="mt-0.5 text-xs leading-snug text-muted">{a.note}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Field>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Liquidity allocation" error={err("liquidityPct")} hint="Share of net raise paired into the pool"><Input inputMode="decimal" value={f.liquidityPct} onChange={(e) => set("liquidityPct", e.target.value)} suffix="%" /></Field>
                  <Field label="LP lock duration" error={err("lockDays")}><Input inputMode="numeric" value={f.lockDays} onChange={(e) => set("lockDays", e.target.value)} suffix="days" /></Field>
                  <Field label="Pool type"><Input value="Constant product (V2)" readOnly /></Field>
                </div>
                <div className="grid grid-cols-2 gap-4 rounded-xl border border-line bg-bg p-4 sm:grid-cols-4">
                  <Stat label="Initial liquidity (max)" value={`${fmt(num(f.hardCap) * num(f.liquidityPct) / 100)} ${f.quote}`} />
                  <Stat label="Paired tokens (max)" value={fmt(c.lpTokens)} />
                  <Stat label="Listing price" value={`${fmt(num(f.price))} ${f.quote}`} />
                  <Stat label="Listing FDV" value={`${fmt(c.fdv)} ${f.quote}`} />
                </div>
                <p className="text-xs leading-relaxed text-faint">If no DEX router has been verified on {LAUNCH_CHAIN.name}, both legs of liquidity are time-locked in the LiquidityLocker contract for the creator to seed a pool after unlock. Unused liquidity and unsold tokens are burned at finalize.</p>
                {touched[3] && errors.allocation && <Warn>{errors.allocation}</Warn>}
              </>
            )}

            {step === 4 && (
              <>
                <ReviewSection title="Project" rows={[["Name", f.projectName], ["Token", `${f.tokenName} ($${f.symbol})`], ["Website", f.website || "—"]]} onEdit={() => setStep(0)} />
                <ReviewSection title="Token" rows={[["Total supply", `${fmt(c.supply, 0)} ${f.symbol}`], ["Decimals", f.decimals], ["Creator", `${f.creatorPct}% · ${f.creatorCliffDays}d cliff / ${f.creatorVestDays}d vest`], ["Treasury", `${f.treasuryPct}% → ${treasury.slice(0, 10)}…`], ...(c.index > 0 ? [["Elysium Index", `${indexPct}% · community vault`] as [string, string]] : []), ["Community", `${fmt(c.comm, 0)} → ${community.slice(0, 10)}…`]]} onEdit={() => setStep(1)} />
                <ReviewSection title="Sale" rows={[["Type", f.saleType === "private" ? `Private · ${wl.good.length} wallets` : "Public"], ["Price", `${f.price} ${f.quote}`], ["Caps", `${f.softCap} soft / ${f.hardCap} hard ${f.quote}`], ["Per wallet", `${f.minC} – ${f.maxC} ${f.quote}`], ["Window", `${new Date(f.start).toLocaleString()} · ${f.durationDays} days`], ["Buyer vesting", `${f.tgePct}% TGE, ${f.vestDays}d linear`]]} onEdit={() => setStep(2)} />
                <ReviewSection title="Liquidity" rows={[["Pair", `${f.symbol}/${f.quote}`], ["Liquidity", `${f.liquidityPct}% of net raise`], ["LP lock", `${f.lockDays} days`]]} onEdit={() => setStep(3)} />

                <div className="rounded-xl border border-line bg-bg p-4">
                  <div className="mb-3 text-sm font-medium">Deployment costs</div>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                    <Stat label="Creation fee" value={creationFee !== undefined ? `${formatEther(creationFee as bigint)} HYPE` : LAUNCH_FACTORY ? "Loading…" : "—"} />
                    <Stat label="Platform fee on raise" value={feeBps !== undefined ? `${Number(feeBps) / 100}%` : "—"} />
                    <Stat label="Estimated gas" value={gas && gasPrice ? `${fmt(Number(formatEther(gas * gasPrice)), 5)} HYPE` : !address ? "Connect wallet" : gasErr ? "Unavailable" : LAUNCH_FACTORY ? "Estimating…" : "—"} />
                  </div>
                  {gasErr && <p className="mt-3 text-xs text-danger">Simulation failed: {(gasErr as { shortMessage?: string }).shortMessage ?? gasErr.message}</p>}
                </div>

                {!AUDITED && <Warn>The launchpad contracts are not independently audited. Your sale&apos;s hard cap is limited by the platform.</Warn>}
                {!LAUNCH_FACTORY ? (
                  <Warn>Launch contracts are not deployed on this environment yet (NEXT_PUBLIC_LAUNCH_FACTORY is unset). Deploy them with <code className="text-fg">pnpm --filter @elysium-launchpad/contracts {IS_MAINNET ? "deploy:elysium" : "deploy:elysium-testnet"}</code>, then configure the address.</Warn>
                ) : (
                  <>
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-4 text-sm">
                      <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5 size-4 accent-[#c5f04a]" />
                      <span className="text-muted">I confirm these parameters are final. Token supply, sale terms and allocations cannot be changed after deployment, and I understand the risks of deploying {IS_MAINNET ? "with real funds on Elysium mainnet" : "on testnet"}{AUDITED ? "" : " using contracts that have not been independently audited"}.</span>
                    </label>
                    <GateButton>
                      <Button variant="primary" size="lg" className="w-full" disabled={!confirm || !args} loading={busy} onClick={deploy}><Rocket className="size-4" />Deploy launch</Button>
                    </GateButton>
                  </>
                )}
              </>
            )}
          </div>
          <div className="flex justify-between border-t border-line px-5 py-4">
            <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}><ChevronLeft className="size-4" />Back</Button>
            {step < 4 && <Button variant="primary" onClick={next}>Continue<ChevronRight className="size-4" /></Button>}
          </div>
        </Card>

        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              {logo ? <img src={logo} alt="" className="size-11 rounded-lg object-cover" /> : <TokenMark symbol={f.symbol || "??"} hue={f.symbol ? f.symbol.charCodeAt(0) * 7 : 80} size={44} />}
              <div className="min-w-0">
                <div className="truncate font-medium">{f.projectName || "Untitled project"}</div>
                <div className="num text-xs text-muted">${f.symbol || "TICKER"} · {f.symbol || "TOKEN"}/{f.quote}</div>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4">
              <Stat label="Hard cap" value={`${fmt(num(f.hardCap))} ${f.quote}`} />
              <Stat label="Price" value={`${fmt(num(f.price))}`} />
              <Stat label="Tokens for sale" value={fmt(c.saleTokens)} />
              <Stat label="Listing FDV" value={fmt(c.fdv)} />
            </div>
          </Card>
          <Card className="p-5">
            <div className="mb-4 text-xs uppercase tracking-[0.08em] text-faint">Allocation</div>
            {c.comm >= 0 && c.supply > 0 ? (
              <Donut size={130} data={[
                { label: "Sale", value: c.saleTokens / c.supply }, { label: "Liquidity", value: c.lpTokens / c.supply },
                { label: "Creator", value: c.creator / c.supply }, { label: "Treasury", value: c.treas / c.supply },
                ...(c.index > 0 ? [{ label: "Elysium Index", value: c.index / c.supply }] : []), { label: "Community", value: c.comm / c.supply },
              ]} />
            ) : <p className="text-sm text-danger">Allocations exceed total supply.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

function Warn({ children }: { children: React.ReactNode }) {
  return <div className="flex gap-2 rounded-lg border border-warn/25 bg-warn/[0.06] p-3 text-xs leading-relaxed text-muted"><AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" /><div>{children}</div></div>;
}

function AllocationTable({ c, symbol, error }: { c: { supply: number; saleTokens: number; lpTokens: number; creator: number; treas: number; index: number; comm: number }; symbol: string; error?: string }) {
  const rows: [string, number, string][] = [
    ["Sale", c.saleTokens, "Hard cap ÷ price"], ["Liquidity reserve", c.lpTokens, "Max tokens paired at listing"],
    ["Creator (vested)", c.creator, "TokenVesting schedule"], ["Treasury", c.treas, "Sent at creation"],
    ...(c.index > 0 ? [["Elysium Index", c.index, "Community vault, released at finalize"] as [string, number, string]] : []),
    ["Community", c.comm, "Remainder of supply"],
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([k, v, note]) => (
            <tr key={k} className="border-b border-line last:border-0">
              <td className="px-4 py-2.5">{k}<div className="text-xs text-faint">{note}</div></td>
              <td className={cn("num px-4 py-2.5 text-right", v < 0 && "text-danger")}>{fmt(v)} {symbol}</td>
              <td className="num w-20 px-4 py-2.5 text-right text-muted">{c.supply > 0 ? ((v / c.supply) * 100).toFixed(1) : "—"}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <div className="border-t border-line p-3"><Warn>{error}</Warn></div>}
    </div>
  );
}

function ReviewSection({ title, rows, onEdit }: { title: string; rows: [string, string][]; onEdit: () => void }) {
  return (
    <div className="rounded-xl border border-line">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-sm font-medium">{title}</span>
        <button onClick={onEdit} className="text-xs text-muted hover:text-lime">Edit</button>
      </div>
      <dl className="divide-y divide-line/70 text-sm">
        {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-4 py-2"><dt className="text-muted">{k}</dt><dd className="num truncate text-right">{v}</dd></div>)}
      </dl>
    </div>
  );
}
