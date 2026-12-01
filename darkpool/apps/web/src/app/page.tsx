import Link from "next/link";
import { ArrowRight, Eye, EyeOff, FileLock2, Layers, Scale, ShieldCheck, Timer } from "lucide-react";
import { LandingStats } from "./landing-stats";

const STEPS = [
  { icon: FileLock2, title: "Sign and seal", body: "Your wallet signs an EIP-712 limit order. The browser encrypts it with HPKE to the matcher key published on-chain. The API stores ciphertext only." },
  { icon: Layers, title: "Sealed batch auction", body: "Every second, the matcher clears each market at a single price that maximises matched volume. Arriving a few milliseconds earlier gains nothing." },
  { icon: Scale, title: "Verified settlement", body: "The settlement contract re-checks every signature, limit, expiry and fill cap, enforces one price per batch, and moves vault balances atomically." },
  { icon: EyeOff, title: "Private status", body: "Status updates are encrypted to a key derived from your wallet. Only you can read where your order stands." },
];

const PRIVATE = [
  "Unfilled orders: size, limit price and side",
  "Cancelled and expired orders, entirely",
  "When you placed an order (batched settlement)",
  "Your order list and history (client-encrypted)",
];
const PUBLIC = [
  "Filled quantity and the batch clearing price",
  "The wallets of filled orders (vault balance changes)",
  "Vault deposits and withdrawals",
  "In operator-trusted mode: everything, to the matcher operator",
];

export default function Landing() {
  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div className="grid-lines pointer-events-none absolute inset-0" />
        <div className="hero-backdrop pointer-events-none absolute inset-0" />
        <div className="relative mx-auto max-w-[1180px] px-4 pb-20 pt-20 sm:px-6 sm:pt-28">
          <div className="fade-up inline-flex items-center gap-2 rounded-full border border-line-2 bg-panel/70 px-3 py-1 text-xs text-muted">
            <span className="size-1.5 rounded-full bg-accent" /> Private order matching on Elysium · chain 99901
          </div>
          <h1 className="fade-up mt-6 max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight text-fg sm:text-6xl">
            Trade privately.<br /><span className="text-muted">Settle transparently.</span>
          </h1>
          <p className="fade-up mt-6 max-w-xl text-[15px] leading-relaxed text-muted">
            DARKPOOL keeps your trading intent off the public chain until it executes. Orders are encrypted in your browser, matched in sealed
            uniform-price auctions, and settled by a contract that enforces every limit you signed.
          </p>
          <div className="fade-up mt-9 flex flex-wrap gap-3">
            <Link href="/trade" className="inline-flex h-12 items-center gap-2 rounded-md bg-accent px-6 text-[15px] font-medium text-bg hover:bg-accent-strong">
              Open terminal <ArrowRight className="size-4" />
            </Link>
            <Link href="/docs" className="inline-flex h-12 items-center rounded-md border border-line-2 bg-panel-2 px-6 text-[15px] text-fg hover:bg-panel-3">
              Read the trust model
            </Link>
          </div>
          <LandingStats />
        </div>
      </section>

      <section className="mx-auto max-w-[1180px] px-4 py-20 sm:px-6">
        <div className="mb-10 max-w-2xl">
          <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">Lifecycle</div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">From intent to settlement</h2>
        </div>
        <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="bg-panel p-6">
              <div className="flex items-center justify-between">
                <s.icon className="size-5 text-accent" />
                <span className="num text-xs text-faint">0{i + 1}</span>
              </div>
              <h3 className="mt-6 font-medium text-fg">{s.title}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[1180px] px-4 pb-20 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-line bg-panel p-6">
            <div className="flex items-center gap-2 text-sm font-medium"><EyeOff className="size-4 text-accent" /> Protected</div>
            <ul className="mt-4 space-y-3">{PRIVATE.map((x) => <li key={x} className="flex gap-3 text-[13px] text-muted"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-accent" />{x}</li>)}</ul>
          </div>
          <div className="rounded-xl border border-line bg-panel p-6">
            <div className="flex items-center gap-2 text-sm font-medium"><Eye className="size-4 text-muted" /> Public</div>
            <ul className="mt-4 space-y-3">{PUBLIC.map((x) => <li key={x} className="flex gap-3 text-[13px] text-muted"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-faint" />{x}</li>)}</ul>
          </div>
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          {[
            { icon: ShieldCheck, t: "Guarantees that hold against the matcher", b: "No fill below your limit, after expiry or cancel, beyond your size or batch cap, or at a different price than others in the same batch. Enforced by the contract." },
            { icon: Timer, t: "No public mempool to snipe", b: "Elysium has no public mempool. The relayer submits matcher-signed batches at prices both sides signed, so there is no curve to sandwich." },
            { icon: FileLock2, t: "Withdrawals cannot be paused", b: "The vault has no admin path to user funds and no pause on withdrawals. If every service goes down, you still exit on-chain." },
          ].map((x) => (
            <div key={x.t} className="rounded-xl border border-line bg-panel p-6">
              <x.icon className="size-5 text-accent" />
              <h3 className="mt-4 font-medium">{x.t}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{x.b}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-xs leading-relaxed text-faint">
          DARKPOOL reduces information leakage. It does not provide anonymity. Read <Link href="/docs#trust" className="text-accent">the trust model</Link> and{" "}
          <Link href="/docs#limitations" className="text-accent">known limitations</Link> before trading.
        </p>
      </section>
    </div>
  );
}
