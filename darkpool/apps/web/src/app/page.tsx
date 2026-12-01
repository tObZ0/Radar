import Link from "next/link";
import { ArrowRight, Eye, EyeOff, FileLock2, Layers, Scale, ShieldCheck, Timer } from "lucide-react";
import { LandingStats } from "./landing-stats";
import { OrderFlow } from "@/components/fx/order-flow";
import { Scramble } from "@/components/fx/scramble";
import { Redact, Reveal, Spotlight } from "@/components/fx/reveal";
import { CipherBlock } from "@/components/fx/cipher";

const STEPS = [
  { icon: FileLock2, title: "Sign and seal", body: "Your wallet signs an EIP-712 limit order. The browser encrypts it with HPKE to the matcher key published on-chain." },
  { icon: Layers, title: "Sealed batch auction", body: "Every second, each market clears at one price that maximises matched volume. Arriving first gains nothing." },
  { icon: Scale, title: "Verified settlement", body: "The contract re-checks every signature, limit, expiry and fill cap, enforces one price per batch, and settles atomically." },
  { icon: EyeOff, title: "Private status", body: "Status updates are encrypted to a key derived from your wallet. Only you can read where your order stands." },
];

const PRIVATE = ["Unfilled orders: size, limit price and side", "Cancelled and expired orders, entirely", "When you placed an order", "Your order list and history"];
const PUBLIC = ["Filled quantity and the batch clearing price", "Wallets of filled orders", "Vault deposits and withdrawals", "In operator-trusted mode: orders, to the matcher operator"];
const TICKER = ["1-second sealed batches", "uniform clearing price", "HPKE-encrypted orders", "no public order book", "withdrawals never paused", "limits enforced on-chain", "Elysium · chain 99901", "unfilled orders never published"];

export default function Landing() {
  return (
    <div>
      {/* ── hero ── */}
      <section className="relative overflow-hidden border-b border-line">
        <OrderFlow className="absolute inset-0 h-full w-full opacity-60 lg:opacity-100" />
        <div className="grid-lines pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(90deg, var(--bg) 0%, rgba(10,10,13,0.62) 30%, rgba(10,10,13,0.15) 55%, transparent 70%)" }} />
        <div className="relative mx-auto max-w-[1180px] px-4 pb-16 pt-20 sm:px-6 sm:pt-28">
          <div className="fade-up inline-flex items-center gap-2 rounded-full border border-line-2 bg-panel/70 px-3 py-1 text-xs text-muted backdrop-blur">
            <span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" /><span className="relative inline-flex size-1.5 rounded-full bg-accent" /></span>
            Private order matching on Elysium
          </div>
          <h1 className="mt-6 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight text-fg sm:text-7xl">
            <Scramble text="Trade privately." delay={250} /><br />
            <span className="text-muted"><Scramble text="Settle transparently." delay={900} /></span>
          </h1>
          <p className="fade-up mt-6 max-w-lg text-[15px] leading-relaxed text-muted">
            Your intent stays sealed until it executes. Orders are encrypted in your browser, cleared in one-second sealed auctions,
            and settled by a contract that enforces every limit you signed.
          </p>
          <div className="fade-up mt-9 flex flex-wrap gap-3">
            <Link href="/trade" className="group inline-flex h-12 items-center gap-2 rounded-md bg-accent px-6 text-[15px] font-medium text-bg shadow-[0_0_40px_-8px_var(--accent)] transition hover:bg-accent-strong">
              Enter the pool <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link href="/docs" className="inline-flex h-12 items-center rounded-md border border-line-2 bg-panel-2/80 px-6 text-[15px] text-fg backdrop-blur hover:bg-panel-3">
              How it stays private
            </Link>
          </div>
          <LandingStats />
          <p className="mt-6 hidden text-[11px] text-faint lg:block">
            Right: an illustration of the mechanism. Sealed orders (squares) drift into the pool, it clears once a second, and settled trades (circles) surface.
          </p>
        </div>
      </section>

      {/* ── ticker ── */}
      <div className="overflow-hidden border-b border-line bg-panel/60 py-3">
        <div className="marquee flex w-max gap-10 whitespace-nowrap text-xs uppercase tracking-[0.2em] text-faint">
          {[...TICKER, ...TICKER].map((t, i) => <span key={i} className="flex items-center gap-10">{t}<span className="text-accent">✦</span></span>)}
        </div>
      </div>

      {/* ── what the server sees ── */}
      <section className="mx-auto max-w-[1180px] px-4 py-24 sm:px-6">
        <Reveal className="mb-10 max-w-2xl">
          <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">Sealed by default</div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl">What you sign is not what anyone sees</h2>
        </Reveal>
        <div className="grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]">
          <Reveal>
            <Spotlight className="h-full rounded-xl border border-line bg-panel p-6">
              <div className="mb-4 flex items-center justify-between text-xs text-muted"><span>You sign</span><span className="rounded border border-buy/30 bg-buy-soft px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-buy">plaintext · your wallet</span></div>
              <pre className="num text-xs leading-[1.8] text-fg/90">{`{
  "side":   "buy",
  "size":   "250 WHYPE",
  "limit":  "≤ 41.20 USDC",
  "expiry": "1h",
  "minFill": "20%"
}`}</pre>
            </Spotlight>
          </Reveal>
          <div className="flex items-center justify-center py-2 text-accent lg:px-4">
            <div className="float flex flex-col items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-faint">
              <span className="grid size-12 place-items-center rounded-full border border-accent-line bg-accent-soft text-accent"><FileLock2 className="size-5" /></span>
              HPKE seal
            </div>
          </div>
          <Reveal delay={150}>
            <Spotlight className="h-full rounded-xl border border-line bg-panel p-6">
              <div className="mb-4 flex items-center justify-between text-xs text-muted"><span>The server stores</span><span className="rounded border border-accent-line bg-accent-soft px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-accent-strong">2 KB ciphertext · fixed size</span></div>
              <CipherBlock />
            </Spotlight>
          </Reveal>
        </div>
      </section>

      {/* ── lifecycle ── */}
      <section className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-6">
        <Reveal className="mb-10 max-w-2xl">
          <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">Lifecycle</div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl">From intent to settlement</h2>
        </Reveal>
        <div className="relative">
          <div className="absolute left-0 right-0 top-0 hidden h-px bg-line lg:block">
            <span className="signal absolute -top-[3px] size-[7px] rounded-full bg-accent shadow-[0_0_14px_3px_var(--accent)]" />
          </div>
          <div className="grid gap-4 pt-0 sm:grid-cols-2 lg:grid-cols-4 lg:pt-8">
            {STEPS.map((s, i) => (
              <Reveal key={s.title} delay={i * 120}>
                <Spotlight className="h-full rounded-xl border border-line bg-panel p-6 transition-colors hover:border-accent-line">
                  <div className="flex items-center justify-between"><s.icon className="size-5 text-accent" /><span className="num text-xs text-faint">0{i + 1}</span></div>
                  <h3 className="mt-6 font-medium text-fg">{s.title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">{s.body}</p>
                </Spotlight>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── protected vs public ── */}
      <section className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-6">
        <div className="grid gap-4 lg:grid-cols-2">
          <Reveal>
            <Spotlight className="h-full rounded-xl border border-line bg-panel p-6">
              <div className="flex items-center gap-2 text-sm font-medium"><EyeOff className="size-4 text-accent" /> Protected <span className="ml-auto text-[11px] font-normal text-faint">hover to peek</span></div>
              <ul className="mt-5 space-y-3.5">{PRIVATE.map((x, i) => <li key={x} className="flex gap-3 text-[13px] text-muted"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-accent" /><Redact delay={i * 220}>{x}</Redact></li>)}</ul>
            </Spotlight>
          </Reveal>
          <Reveal delay={150}>
            <Spotlight className="h-full rounded-xl border border-line bg-panel p-6">
              <div className="flex items-center gap-2 text-sm font-medium"><Eye className="size-4 text-muted" /> Public on-chain</div>
              <ul className="mt-5 space-y-3.5">{PUBLIC.map((x) => <li key={x} className="flex gap-3 text-[13px] text-muted"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-faint" />{x}</li>)}</ul>
            </Spotlight>
          </Reveal>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {[
            { icon: ShieldCheck, t: "Guarantees against the matcher", b: "No fill below your limit, after expiry or cancel, beyond your size, or at a different price than others in the same batch." },
            { icon: Timer, t: "Nothing to snipe", b: "Elysium has no public mempool, and settlement executes at prices both sides signed. There is no curve to sandwich." },
            { icon: FileLock2, t: "Withdrawals never pause", b: "No admin path to user funds, no pause on withdrawals. If every service goes dark, you still exit on-chain." },
          ].map((x, i) => (
            <Reveal key={x.t} delay={i * 120}>
              <Spotlight className="h-full rounded-xl border border-line bg-panel p-6">
                <x.icon className="size-5 text-accent" />
                <h3 className="mt-4 font-medium">{x.t}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">{x.b}</p>
              </Spotlight>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── closing ── */}
      <section className="relative overflow-hidden border-t border-line">
        <div className="hero-backdrop pointer-events-none absolute inset-0" />
        <Reveal className="relative mx-auto max-w-[1180px] px-4 py-24 text-center sm:px-6">
          <h2 className="caret text-3xl font-semibold tracking-tight sm:text-5xl">Leave no trace before you trade</h2>
          <p className="mx-auto mt-4 max-w-md text-sm text-muted">DARKPOOL reduces information leakage. It does not provide anonymity. Read the trust model before trading.</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/trade" className="inline-flex h-11 items-center gap-2 rounded-md bg-accent px-5 text-sm font-medium text-bg hover:bg-accent-strong">Open terminal <ArrowRight className="size-4" /></Link>
            <Link href="/docs#trust" className="inline-flex h-11 items-center rounded-md border border-line-2 px-5 text-sm hover:bg-panel-2">Trust model</Link>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
