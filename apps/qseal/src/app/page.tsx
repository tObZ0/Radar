import Link from "next/link";
import { HeroSeal } from "@/components/HeroSeal";
import { HashField } from "@/components/motion/HashField";
import { HashRibbon } from "@/components/motion/HashRibbon";
import { Reveal } from "@/components/motion/Reveal";
import { QDay } from "@/components/QDay";
import { WalletButton } from "@/components/WalletButton";
import { Eyebrow, GhostLink, PrimaryLink, Section } from "@/components/ui";
import { PAIR } from "@/lib/config";

const STEPS = [
  {
    n: "01",
    title: "Describe your coin",
    body: "Connect a Solana wallet and enter a name, ticker, description and image. The pair is locked to WBTC.",
  },
  {
    n: "02",
    title: "Generate the Qseal",
    body: "Your browser creates a one-time hash-based keypair and signs a commitment to the coin's metadata. The secret is wiped right after.",
  },
  {
    n: "03",
    title: "Launch on Pump.fun",
    body: "One transaction creates the coin and writes the seal fingerprint on-chain in a memo. Anyone can verify it later.",
  },
];

const FACTS = [
  { k: "67", v: "hash chains per seal" },
  { k: "1,005", v: "SHA-256 steps to build a public key" },
  { k: "2¹²⁸", v: "quantum work to break the hash" },
  { k: "1", v: "transaction to launch and seal" },
];

export default function Home() {
  return (
    <>
      {/* ---------- Hero ---------- */}
      <div className="relative overflow-hidden">
        <HashField className="absolute inset-0 h-full w-full opacity-70 [mask-image:linear-gradient(to_bottom,black_40%,transparent)]" />
        <Section className="relative grid items-center gap-12 pt-16 pb-20 sm:pt-24 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <Reveal><Eyebrow>Post-quantum Bitcoin launchpad · Solana</Eyebrow></Reveal>
            <Reveal delay={80}>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
                Seal your coin for <span className="text-gradient-live">Bitcoin&apos;s quantum future</span>
              </h1>
            </Reveal>
            <Reveal delay={160}>
              <p className="mt-6 max-w-xl text-lg text-muted">
                Qseal launches memecoins on Pump.fun, paired with {PAIR.symbol}, and seals each one with a hash-based
                signature generated in your browser. The seal&apos;s fingerprint lives on-chain next to the coin.
              </p>
            </Reveal>
            <Reveal delay={240}>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <PrimaryLink href="/launch">Launch a coin</PrimaryLink>
                <GhostLink href="/token">$QSEAL token</GhostLink>
                <WalletButton />
              </div>
            </Reveal>
          </div>
          <Reveal delay={200} className="float"><HeroSeal /></Reveal>
        </Section>
      </div>

      <HashRibbon />

      {/* ---------- Facts ---------- */}
      <Section className="grid grid-cols-2 gap-px overflow-hidden py-14 md:grid-cols-4">
        {FACTS.map((f, i) => (
          <Reveal key={f.v} delay={i * 90} className="px-2 py-4 text-center sm:px-4">
            <p className="font-mono text-3xl font-semibold text-btc sm:text-4xl">{f.k}</p>
            <p className="mt-2 text-sm text-muted">{f.v}</p>
          </Reveal>
        ))}
      </Section>

      {/* ---------- What ---------- */}
      <Section className="py-16">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
          <Reveal>
            <Eyebrow>What is Qseal</Eyebrow>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Provenance that does not depend on elliptic curves</h2>
          </Reveal>
          <Reveal delay={120} className="space-y-4 text-muted">
            <p>
              Bitcoin and Solana signatures rely on elliptic-curve cryptography. A large enough quantum computer
              running Shor&apos;s algorithm could forge them. Hash-based signatures are different: their security rests
              only on the hash function, and the best known quantum attack barely dents SHA-256.
            </p>
            <p>
              Bitcoin researchers are designing hash-based schemes such as SHRINCS for that future. Qseal brings the same idea
              to coin launches today: every coin carries a seal that proves who committed to its name, ticker, image and pair,
              and that commitment stays checkable even if elliptic curves fall.
            </p>
          </Reveal>
        </div>
      </Section>

      {/* ---------- Q-Day ---------- */}
      <Section className="py-16">
        <Reveal>
          <Eyebrow>Q-Day</Eyebrow>
          <h2 className="mt-3 max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">What happens when a quantum computer arrives</h2>
          <p className="mt-3 max-w-2xl text-muted">Run it and watch which signature survives.</p>
        </Reveal>
        <Reveal delay={120} className="mt-8"><QDay /></Reveal>
      </Section>

      {/* ---------- How ---------- */}
      <Section className="py-16">
        <Reveal>
          <Eyebrow>How it works</Eyebrow>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Three steps, one transaction</h2>
        </Reveal>
        <Reveal className="relative mt-10">
          {/* connector that draws itself across the three cards */}
          <svg className="pointer-events-none absolute left-0 top-[38px] hidden h-2 w-full md:block" viewBox="0 0 1000 8" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="conn" x1="0" x2="1"><stop offset="0" stopColor="#f7931a" /><stop offset="1" stopColor="#3be3f0" /></linearGradient>
            </defs>
            <line className="draw-line" x1="40" y1="4" x2="960" y2="4" stroke="url(#conn)" strokeWidth="2" strokeDasharray="1000" />
          </svg>
          <div className="grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={300 + i * 220} className="spot relative rounded-2xl border border-line bg-panel p-6">
                <span className="relative z-10 inline-grid h-8 w-8 place-items-center rounded-full border border-btc/50 bg-ink font-mono text-xs text-btc">{s.n}</span>
                <h3 className="mt-4 text-lg font-medium">{s.title}</h3>
                <p className="mt-2 text-sm text-muted">{s.body}</p>
              </Reveal>
            ))}
          </div>
        </Reveal>
        <Link href="/how-it-works" className="mt-6 inline-block text-sm text-q hover:underline">Read the full walkthrough →</Link>
      </Section>

      {/* ---------- Token ---------- */}
      <Section className="py-16">
        <Reveal className="spot glow-btc relative grid items-center gap-8 overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-panel to-panel-2 p-8 sm:p-12 md:grid-cols-[1.4fr_1fr]">
          <HashField density={0.6} className="absolute inset-0 h-full w-full opacity-40" />
          <div className="relative">
            <Eyebrow>Platform token</Eyebrow>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">$QSEAL</h2>
            <p className="mt-3 max-w-lg text-muted">
              The platform token for Qseal, with holder rewards enabled. See the contract address, live market data and
              coins launched through Qseal.
            </p>
          </div>
          <div className="relative flex md:justify-end">
            <PrimaryLink href="/token">View $QSEAL</PrimaryLink>
          </div>
        </Reveal>
      </Section>
    </>
  );
}
