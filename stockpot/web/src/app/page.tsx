import Link from "next/link";
import { PotVisual } from "@/components/pot-visual";
import { FactStrip } from "@/components/fact-strip";
import { TokenGrid } from "@/components/token-grid";
import { FeeSplit } from "@/components/fee-split";
import { RoundPreview } from "@/components/round-preview";

const STEPS = [
  {
    n: "01",
    title: "Launch a token",
    body: "Name your token, describe the product and set a treasury. It sells on a fair bonding curve with a fixed supply, no presale and no token tax.",
  },
  {
    n: "02",
    title: "Every trade fills the pot",
    body: "Each buy and sell pays a 1% fee in ETH. Half goes into your token's pot, the rest funds your treasury, the $POT pot and the protocol.",
  },
  {
    n: "03",
    title: "Loyal holders get ZEC, privately",
    body: "Every hour the pot is paid out in ZEC to your top 100 holders, ranked by the lowest balance each held. Each payment goes to a shielded Zcash address.",
  },
];

const TRUST = [
  { title: "Loyal holders, not snipers", body: "Payout weight is the lowest balance a wallet held over the last hour. Buying minutes before a round earns nothing." },
  { title: "Rewards that stay private", body: "ZEC goes to shielded addresses. Who received a reward and how much isn't written to a public ledger." },
  { title: "Never your keys", body: "Holders add a receiving address, encrypted in their browser. Stockpot never asks for a seed phrase or a private key." },
  { title: "Team tokens visibly locked", body: "Up to 10% team allocation, held in a vesting contract with a cliff and at least six months of linear release." },
  { title: "No taxes, no owner keys on the token", body: "Plain fixed-supply ERC-20 with permit. No mint, no blacklist, no transfer tax. Liquidity is burned at graduation." },
  { title: "Every round on the record", body: "Each round's pot, holder count and a commitment to the split are posted on-chain, followed by a receipt for the ZEC paid." },
];

export default function Home() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-12 md:grid-cols-[1.15fr_1fr] md:pt-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-up" /> Token launchpad · Robinhood Chain · rewards in ZEC
          </span>
          <h1 className="mt-5 text-5xl font-extrabold leading-[1.02] tracking-tight md:text-6xl">
            Launch a token.
            <br />
            Fill its pot.
            <br />
            <span className="text-pot">Loyal holders get ZEC, paid privately.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
            Half of every trading fee fills your token&apos;s pot. Every hour, the pot pays your top 100 loyal holders in ZEC, sent
            to shielded Zcash addresses so rewards stay private.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/launch" className="rounded-full bg-pot px-6 py-3 font-semibold text-white shadow-sm hover:brightness-110">
              Launch your token
            </Link>
            <Link href="/rewards" className="rounded-full border border-line bg-card px-6 py-3 font-semibold hover:border-ink">
              Get your ZEC rewards
            </Link>
          </div>
        </div>
        <div className="flex justify-center">
          <PotVisual />
        </div>
      </section>

      <FactStrip />

      <section id="why" className="mx-auto grid max-w-6xl scroll-mt-20 items-center gap-12 px-5 pt-20 md:grid-cols-[1fr_440px]">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight">Why Stockpot exists</h2>
          <p className="mt-3 max-w-lg leading-relaxed text-muted">
            Most launchpads reward whoever trades fastest. Stockpot exists to reward the people who stay: every token&apos;s pot
            pays its loyal holders in ZEC, paid privately.
          </p>
          <p className="mt-3 max-w-lg leading-relaxed text-muted">
            On a public chain, every reward is a public record of who holds what and who got paid. Paying in ZEC to shielded
            addresses means a holder&apos;s reward is theirs alone: the payment&apos;s recipient and amount aren&apos;t visible on a public
            ledger.
          </p>
          <ul className="mt-6 space-y-3 text-sm">
            {[
              "One reward for every token: ZEC, nothing to configure",
              "The whole pot is paid out every round, nothing is held back",
              "Each round's total is on-chain; each holder's payment is shielded",
            ].map((x) => (
              <li key={x} className="flex gap-3">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-pot" />
                {x}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex justify-center md:justify-end">
          <RoundPreview />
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
            <p className="mt-1 text-sm text-muted">Newest first. Pots and ZEC rounds are read live from the chain.</p>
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
