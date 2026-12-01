import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, FileText, Fingerprint, History, Link2, Radar, ShieldCheck } from "lucide-react";
import { SiteHeader } from "@/components/landing/site-header";
import { HeroVisual } from "@/components/landing/hero-visual";
import { Reveal } from "@/components/landing/reveal";
import { Faq } from "@/components/landing/faq";
import { LiveProtocol } from "@/components/landing/live-protocol";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { XLink } from "@/components/brand/x-link";

const steps = [
  {
    n: "01",
    title: "Derive",
    body: "Sign one message. Your browser turns the signature into a spending key and a viewing key. Nothing is uploaded.",
    code: "sig → keccak → (s, v)",
  },
  {
    n: "02",
    title: "Share",
    body: "Publish one stealth meta-address as a link, a QR code or in the on-chain registry. It never changes.",
    code: "st:elysium:0x‹S›‹V›",
  },
  {
    n: "03",
    title: "Get paid",
    body: "Each payer's browser derives a brand-new address from your link. Funds land there and an announcement is posted.",
    code: "P = S + H(r·V)·G",
  },
  {
    n: "04",
    title: "Collect",
    body: "Your viewing key finds the announcements meant for you. Your spending key opens each address so you can sweep it.",
    code: "p = s + H(v·R)",
  },
];

const features = [
  { icon: ArrowDownLeft, title: "Reusable pay links", body: "One link, endless one-time addresses. Share it publicly without exposing your balance." },
  { icon: ArrowUpRight, title: "Private sending", body: "Pay any SHADE link, ERC-5564 meta-address or registered wallet in HYPE or ERC-20." },
  { icon: Radar, title: "Discovery", body: "An incremental scanner with view-tag filtering finds every payment addressed to you." },
  { icon: ShieldCheck, title: "Gas-aware collection", body: "Sweep to a fresh wallet with exact gas accounting and privacy warnings before you sign." },
  { icon: Link2, title: "Payment requests", body: "Fixed-amount or open requests with memos and expiry, signed by your stealth identity." },
  { icon: FileText, title: "Invoices", body: "Itemised invoices matched to on-chain payments through private tags only you can read." },
  { icon: History, title: "Encrypted history", body: "A complete ledger of what you sent, received and swept, encrypted on this device." },
  { icon: Fingerprint, title: "Registry identity", body: "Optionally publish your meta-address so anyone can pay your plain 0x address privately." },
];

export default function Landing() {
  return (
    <div className="grain relative overflow-x-clip">
      <SiteHeader />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[900px] bg-[radial-gradient(50%_45%_at_70%_20%,rgb(255_255_255/0.07),transparent_70%)]" />

      {/* Hero */}
      <section className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pt-32 pb-24 md:grid-cols-[1.05fr_1fr] md:px-8 md:pt-40 md:pb-32">
        <Reveal>
          <div className="eyebrow mb-6 flex items-center gap-3">
            <span className="h-px w-8 bg-mist/50" /> Stealth payments · Elysium
          </div>
          <h1 className="font-display text-[3.6rem] leading-[0.95] tracking-[-0.02em] md:text-[5.4rem]">
            Be paid.
            <br />
            <em className="text-metal text-metal-animated">Stay unseen.</em>
          </h1>
          <p className="mt-8 max-w-md text-[17px] leading-relaxed text-silver">
            SHADE gives you one reusable payment link. Every payment through it lands at a fresh address that only your keys can open. No mixer, no pool, no custody.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-3">
            <Link href="/app">
              <Button size="lg">
                Open SHADE <ArrowRight className="size-4" />
              </Button>
            </Link>
            <a href="#how">
              <Button size="lg" variant="ghost">
                How it works
              </Button>
            </a>
          </div>
          <dl className="mt-14 grid max-w-md grid-cols-3 gap-6 border-t border-line pt-6">
            {[
              ["ERC-5564", "standard"],
              ["0", "servers"],
              ["0", "custody"],
            ].map(([v, k]) => (
              <div key={k}>
                <dt className="eyebrow !text-[10px]">{k}</dt>
                <dd className="mt-1.5 font-display text-2xl">{v}</dd>
              </div>
            ))}
          </dl>
        </Reveal>
        <Reveal delay={0.15}>
          <HeroVisual />
        </Reveal>
      </section>

      {/* Problem */}
      <section className="relative mx-auto max-w-6xl px-5 py-24 md:px-8">
        <Reveal className="max-w-2xl">
          <div className="eyebrow mb-4">The problem</div>
          <h2 className="font-display text-4xl leading-tight md:text-5xl">A public address is a public diary.</h2>
          <p className="mt-5 text-lg leading-relaxed text-mist">
            Share it once and anyone can read your income, your clients and your balance, forever. SHADE keeps payments on-chain while keeping your ledger closed.
          </p>
        </Reveal>
        <div className="mt-14 grid gap-4 md:grid-cols-2">
          <Reveal>
            <div className="surface h-full p-7">
              <div className="flex items-center justify-between">
                <div className="text-sm text-silver">Ordinary address</div>
                <span className="font-mono text-[11px] text-bad">exposed</span>
              </div>
              <ul className="mt-6 grid gap-2 font-mono text-[13px]">
                {[
                  ["client A", "4,200"],
                  ["client B", "1,150"],
                  ["payroll", "890"],
                ].map(([w, a]) => (
                  <li key={w} className="flex justify-between rounded-lg bg-ink px-3.5 py-2.5 text-silver">
                    <span>0x41c…9e2 ← {w}</span>
                    <span>+{a} HYPE</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex justify-between border-t border-line pt-4 text-sm">
                <span className="text-mist">Visible balance</span>
                <span className="font-mono">6,240 HYPE</span>
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="surface-raised h-full p-7">
              <div className="flex items-center justify-between">
                <div className="text-sm text-silver">With SHADE</div>
                <span className="font-mono text-[11px] text-ok">private</span>
              </div>
              <ul className="mt-6 grid gap-2 font-mono text-[13px]">
                {["0x9be…4a7", "0xc21…8b4", "0x7f3…1c9"].map((a) => (
                  <li key={a} className="flex justify-between rounded-lg bg-ink px-3.5 py-2.5 text-silver">
                    <span>{a} ← ?</span>
                    <span className="text-mist">one-time</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex justify-between border-t border-line pt-4 text-sm">
                <span className="text-mist">Link between them</span>
                <span>only you can see it</span>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* How */}
      <section id="how" className="relative mx-auto max-w-6xl scroll-mt-20 px-5 py-24 md:px-8">
        <Reveal className="max-w-2xl">
          <div className="eyebrow mb-4">How it works</div>
          <h2 className="font-display text-4xl leading-tight md:text-5xl">Ordinary elliptic-curve maths, used to keep you out of view.</h2>
        </Reveal>
        <div className="mt-14 grid gap-px overflow-hidden rounded-[1.25rem] bg-line md:grid-cols-4">
          {steps.map((s, i) => (
            <Reveal key={s.n} delay={i * 0.08} className="bg-graphite p-7">
              <div className="font-mono text-xs text-mist">{s.n}</div>
              <h3 className="mt-8 font-display text-3xl">{s.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-mist">{s.body}</p>
              <div className="mt-8 rounded-lg bg-ink px-3 py-2 font-mono text-[11.5px] text-silver">{s.code}</div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="relative mx-auto max-w-6xl scroll-mt-20 px-5 py-24 md:px-8">
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div className="eyebrow mb-4">Features</div>
            <h2 className="font-display text-4xl leading-tight md:text-5xl">Private payments you can run a business on.</h2>
          </div>
          <Link href="/app" className="text-sm text-silver transition hover:text-bone">
            Open the app →
          </Link>
        </Reveal>
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f, i) => (
            <Reveal key={f.title} delay={(i % 4) * 0.06}>
              <div className="surface group h-full p-6 transition-transform duration-500 hover:-translate-y-1">
                <div className="grid size-10 place-items-center rounded-xl bg-charcoal text-silver shadow-[var(--shadow-panel)] transition group-hover:text-bone">
                  <f.icon className="size-4.5" strokeWidth={1.6} />
                </div>
                <h3 className="mt-6 font-medium">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-mist">{f.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Protocol */}
      <section id="protocol" className="relative mx-auto grid max-w-6xl scroll-mt-20 gap-12 px-5 py-24 md:grid-cols-2 md:px-8">
        <Reveal>
          <div className="eyebrow mb-4">Verify, don&apos;t trust</div>
          <h2 className="font-display text-4xl leading-tight md:text-5xl">Open standards. Checked live.</h2>
          <p className="mt-5 leading-relaxed text-mist">
            SHADE uses the canonical ERC-5564 Announcer and ERC-6538 Registry that already exist on Elysium. Before enabling a feature, your browser fetches their bytecode and compares it with the reference implementation.
          </p>
          <div className="mt-10 grid grid-cols-2 gap-6 text-sm">
            <div>
              <div className="eyebrow mb-3 !text-ok/80">Hidden</div>
              <ul className="grid gap-2 text-silver">
                <li>Who received a payment</li>
                <li>That payments share a recipient</li>
                <li>Your total income and balance</li>
              </ul>
            </div>
            <div>
              <div className="eyebrow mb-3 !text-warn/80">Still public</div>
              <ul className="grid gap-2 text-silver">
                <li>The sender and amount</li>
                <li>Timing, if you sweep instantly</li>
                <li>You, if you sweep to your wallet</li>
              </ul>
            </div>
          </div>
        </Reveal>
        <Reveal delay={0.1}>
          <LiveProtocol />
        </Reveal>
      </section>

      {/* FAQ */}
      <section id="faq" className="relative mx-auto max-w-4xl scroll-mt-20 px-5 py-24 md:px-8">
        <Reveal>
          <div className="eyebrow mb-4">Questions</div>
          <h2 className="mb-12 font-display text-4xl md:text-5xl">Asked in confidence.</h2>
          <Faq />
        </Reveal>
      </section>

      {/* CTA */}
      <section className="relative mx-auto max-w-6xl px-5 py-28 text-center md:px-8">
        <Reveal>
          <h2 className="font-display text-5xl leading-none md:text-7xl">
            Step into the <em className="text-metal">shade.</em>
          </h2>
          <p className="mx-auto mt-6 max-w-md text-mist">Beta software. Unaudited. Non-custodial. Start with small amounts.</p>
          <p className="mt-3 text-sm text-mist">
            Follow updates on <XLink label className="text-silver" />
          </p>
          <Link href="/app" className="mt-10 inline-block">
            <Button size="lg">
              Open SHADE <ArrowRight className="size-4" />
            </Button>
          </Link>
        </Reveal>
      </section>

      <footer className="relative border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-5 py-10 text-xs text-mist md:px-8">
          <Logo />
          <XLink label className="text-silver" />
          <p>Non-custodial stealth payments on Elysium · ERC-5564 / ERC-6538 · No backend, no tracking.</p>
        </div>
      </footer>
    </div>
  );
}
