import Link from "next/link";
import { HeroSeal } from "@/components/HeroSeal";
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

export default function Home() {
  return (
    <>
      <Section className="grid items-center gap-12 pt-16 pb-20 sm:pt-24 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <Eyebrow>Post-quantum Bitcoin launchpad · Solana</Eyebrow>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            Seal your coin for <span className="text-gradient">Bitcoin&apos;s quantum future</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted">
            Qseal launches memecoins on Pump.fun, paired with {PAIR.symbol}, and seals each one with a hash-based
            signature generated in your browser. The seal&apos;s fingerprint lives on-chain next to the coin.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <PrimaryLink href="/launch">Launch a coin</PrimaryLink>
            <GhostLink href="/token">$QSEAL token</GhostLink>
            <WalletButton />
          </div>
        </div>
        <HeroSeal />
      </Section>

      <Section className="py-16">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <Eyebrow>What is Qseal</Eyebrow>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Provenance that does not depend on elliptic curves</h2>
          </div>
          <div className="space-y-4 text-muted">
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
          </div>
        </div>
      </Section>

      <Section className="py-16">
        <Eyebrow>How it works</Eyebrow>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Three steps, one transaction</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.n} className="rounded-2xl border border-line bg-panel p-6">
              <span className="font-mono text-sm text-btc">{s.n}</span>
              <h3 className="mt-3 text-lg font-medium">{s.title}</h3>
              <p className="mt-2 text-sm text-muted">{s.body}</p>
            </div>
          ))}
        </div>
        <Link href="/how-it-works" className="mt-6 inline-block text-sm text-q hover:underline">Read the full walkthrough →</Link>
      </Section>

      <Section className="py-16">
        <div className="glow-btc grid items-center gap-8 rounded-3xl border border-line bg-gradient-to-br from-panel to-panel-2 p-8 sm:p-12 md:grid-cols-[1.4fr_1fr]">
          <div>
            <Eyebrow>Platform token</Eyebrow>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">$QSEAL</h2>
            <p className="mt-3 max-w-lg text-muted">
              The platform token for Qseal, with holder rewards enabled. See the contract address, live market data and
              coins launched through Qseal.
            </p>
          </div>
          <div className="flex md:justify-end">
            <PrimaryLink href="/token">View $QSEAL</PrimaryLink>
          </div>
        </div>
      </Section>
    </>
  );
}
