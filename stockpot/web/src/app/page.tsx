import Link from "next/link";
import { BasketPreview } from "@/components/basket-preview";
import { PotVisual } from "@/components/pot-visual";
import { FactStrip } from "@/components/fact-strip";
import { TokenGrid } from "@/components/token-grid";
import { FeeSplit } from "@/components/fee-split";

const STEPS = [
  {
    n: "01",
    title: "Launch with a basket",
    body: "Name your token, describe the product, set a treasury, and pick up to five Stock Tokens or ETH with weights. That basket is your holders' reward.",
  },
  {
    n: "02",
    title: "Every trade fills the pot",
    body: "Each buy and sell pays a 1% fee in ETH. Half goes into your token's stockpot, the rest funds your treasury, the $POT pot and the protocol.",
  },
  {
    n: "03",
    title: "Paid hourly, in stocks",
    body: "Every hour the pot buys the basket on-chain and sends it straight to your top 100 holders' wallets. Every payout is an on-chain event.",
  },
];

const TRUST = [
  { title: "Loyal holders, not snipers", body: "Payout weight is the lowest balance a wallet held over the last hour. Buying minutes before a round earns nothing." },
  { title: "Team tokens visibly locked", body: "Up to 10% team allocation, held in a vesting contract with a cliff and at least six months of linear release." },
  { title: "A treasury that builds", body: "20% of every fee goes to the project's treasury, so trading volume funds the product instead of a dev wallet dump." },
  { title: "No taxes, no owner keys on the token", body: "Plain fixed-supply ERC-20 with permit. No mint, no blacklist, no transfer tax. Liquidity is burned at graduation." },
  { title: "Nothing gets lost", body: "If a Stock Token refuses a transfer (e.g. jurisdiction rules), the payout stays claimable to any wallet you choose." },
  { title: "Keeper can't touch funds", body: "The keeper only submits the holder list. Basket, weights and amounts are fixed on-chain, and the whole pot is paid every round." },
];

export default function Home() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-12 md:grid-cols-[1.15fr_1fr] md:pt-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-up" /> Utility token launchpad · Robinhood Chain
          </span>
          <h1 className="mt-5 text-5xl font-extrabold leading-[1.02] tracking-tight md:text-6xl">
            Launch a token.
            <br />
            <span className="text-pot">Fill its stockpot.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
            For teams shipping real products. Your token&apos;s trading fees buy a basket of Stock Tokens like NVDA, TSLA and SPY
            and pay it to your loyal holders every hour, while funding your treasury.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/launch" className="rounded-full bg-pot px-6 py-3 font-semibold text-white shadow-sm hover:brightness-110">
              Launch your token
            </Link>
            <Link href="#explore" className="rounded-full border border-line bg-card px-6 py-3 font-semibold hover:border-ink">
              Explore projects
            </Link>
          </div>
        </div>
        <div className="flex justify-center">
          <PotVisual />
        </div>
      </section>

      <FactStrip />

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-20 md:grid-cols-[1fr_440px]">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight">Every token gets a stockpot</h2>
          <p className="mt-3 max-w-lg leading-relaxed text-muted">
            The token page shows exactly what holders get: what is in the pot, what each asset in the basket will buy next
            round, and who was paid last round. Every number is read from the chain.
          </p>
          <ul className="mt-6 space-y-3 text-sm">
            {[
              "Up to five assets per basket, fixed at launch",
              "The whole pot is spent every round, nothing is held back",
              "Every payout is a public on-chain event",
            ].map((x) => (
              <li key={x} className="flex gap-3">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-pot" />
                {x}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex justify-center md:justify-end">
          <BasketPreview />
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
        <h2 className="text-3xl font-extrabold tracking-tight">How it works</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.n} className="rounded-2xl border border-line bg-card p-6">
              <div className="font-mono text-sm font-bold text-gold">{s.n}</div>
              <h3 className="mt-3 text-lg font-bold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-6">
          <FeeSplit />
        </div>
      </section>

      <section className="bg-ink py-20 text-paper">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-3xl font-extrabold tracking-tight">Built for projects, not pumps</h2>
          <p className="mt-2 max-w-2xl text-paper/70">Trust signals are enforced by contracts, not promised in a pinned post.</p>
          <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {TRUST.map((t) => (
              <div key={t.title} className="border-t border-paper/15 pt-4">
                <h3 className="font-bold">{t.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-paper/70">{t.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="explore" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">Projects</h2>
            <p className="mt-1 text-sm text-muted">Newest first. Pots and payouts are read live from the chain.</p>
          </div>
          <Link href="/launch" className="hidden text-sm font-semibold text-pot sm:block">Launch yours →</Link>
        </div>
        <div className="mt-8">
          <TokenGrid />
        </div>
      </section>
    </>
  );
}
