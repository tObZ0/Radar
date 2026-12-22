import Link from "next/link";
import { ArrowRight, Coins, Droplets, Hammer, ShieldAlert, Wallet, Waves, Bell, Compass, Flame } from "lucide-react";
import { CHAINS } from "@radar/chains";
import { Button } from "@/components/ui/button";
import { Wordmark, RadarIcon } from "@/components/radar/logo";
import { NetworkStatus, LatestPoolEvents } from "@/components/radar/live-preview";
import { Faq } from "@/components/radar/faq";

const features = [
  { icon: Coins, title: "Token intelligence", href: "/app/tokens", points: ["Name, symbol, decimals and supply read directly from the contract", "Price from the deepest DEX pool, only when liquidity is sufficient", "FDV clearly separated from market cap", "Holders, concentration and recent transfers where indexed data exists"] },
  { icon: Wallet, title: "Wallet intelligence", href: "/app/wallets", points: ["Native and token balances read live via RPC", "Transaction and transfer history with filters", "First observed activity, counterparties, large movements", "Activity across every supported network"] },
  { icon: Droplets, title: "Liquidity monitoring", href: "/app/liquidity", points: ["New pools from DEX factory events", "Swaps, liquidity additions and removals", "Separate constant-product (v2) and concentrated (v3) adapters", "Every event linked to its transaction"] },
  { icon: ShieldAlert, title: "Contract risk analysis", href: "/app/contracts", points: ["Owner, mint, blacklist, pause and fee capabilities", "EIP-1967 / EIP-1167 proxy detection", "Each finding shows evidence, method and limitations", "Transparent indicator score — never a safety guarantee"] },
];

const more = [
  { icon: Waves, title: "Whale Radar", href: "/app/whales", text: "Large swaps and transfers with USD values from stable or native legs." },
  { icon: Hammer, title: "Deployer Radar", href: "/app/deployers", text: "Contracts created by an address — direct and factory-traced, labelled separately." },
  { icon: Compass, title: "Discovery", href: "/app/discover", text: "New pools and tokens ranked only by measured activity." },
  { icon: Bell, title: "Alerts", href: "/app/alerts", text: "Rules evaluated by background workers with in-app and webhook delivery." },
  { icon: Flame, title: "Rune Forge", href: "/app/runes", text: "Design a Bitcoin rune, inspect its exact bytes, and race bots to mint it. Simulation only." },
];

const steps = [
  ["Read", "RADAR queries chain RPCs directly for contract state, balances, logs and blocks."],
  ["Index", "A dedicated worker follows DEX factories, pools and watched addresses, with checkpoints and reorg handling."],
  ["Enrich", "Explorer APIs add verification, history and holders. Every value is labelled with its source."],
  ["Alert", "Your rules are evaluated against indexed events. Each alert is deduplicated and delivery is tracked."],
];

export default function Landing() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link href="/" aria-label="RADAR home">
            <Wordmark />
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-muted md:flex" aria-label="Landing">
            <a href="#product" className="hover:text-fg">Product</a>
            <a href="#networks" className="hover:text-fg">Networks</a>
            <a href="#how" className="hover:text-fg">How it works</a>
            <a href="#faq" className="hover:text-fg">FAQ</a>
          </nav>
          <Button asChild size="sm">
            <Link href="/app" data-testid="launch-app-header">Launch App</Link>
          </Button>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-border">
        <svg className="pointer-events-none absolute -right-40 -top-40 size-[720px] opacity-[0.07]" viewBox="0 0 100 100" aria-hidden>
          {[48, 36, 24, 12].map((r) => (
            <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="var(--primary)" strokeWidth="0.3" />
          ))}
          <path d="M50 50 L50 2" stroke="var(--primary)" strokeWidth="0.3" />
          <path d="M50 50 L98 50" stroke="var(--primary)" strokeWidth="0.3" />
        </svg>
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 md:grid-cols-[1.1fr_1fr] md:py-24">
          <div>
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-primary">Multichain DeFi intelligence</p>
            <h1 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">See what&apos;s moving onchain.</h1>
            <p className="mt-5 max-w-xl text-base text-muted sm:text-lg">
              RADAR is an intelligence terminal for tokens, wallets, liquidity, contracts and deployers across EVM networks — starting with Robinhood Chain. Every number comes from the chain or a named provider. When data is unavailable, RADAR says so.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/app" data-testid="launch-app">
                  Launch App <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <a href="#product" data-testid="explore">Explore RADAR</a>
              </Button>
            </div>
          </div>
          <div className="rounded-lg border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <RadarIcon className="size-5" /> Live network status
              </span>
              <span className="text-[11px] text-muted">Direct RPC · refreshes every 30s</span>
            </div>
            <NetworkStatus compact />
          </div>
        </div>
      </section>

      <section id="product" className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">One terminal for onchain investigation</h2>
          <p className="mt-2 max-w-2xl text-muted">Paste an address. RADAR figures out whether it is a token, contract, pool or wallet and shows you what the chain knows about it.</p>
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {features.map((f) => (
              <Link key={f.title} href={f.href} className="group rounded-lg border border-border bg-surface p-5 transition-colors hover:border-primary/60">
                <div className="flex items-center gap-2">
                  <f.icon className="size-5 text-primary" />
                  <h3 className="font-semibold">{f.title}</h3>
                  <ArrowRight className="ml-auto size-4 text-muted transition-transform group-hover:translate-x-0.5" />
                </div>
                <ul className="mt-4 space-y-2 text-sm text-muted">
                  {f.points.map((p) => (
                    <li key={p} className="flex gap-2">
                      <span className="mt-2 size-1 shrink-0 rounded-full bg-primary" />
                      {p}
                    </li>
                  ))}
                </ul>
              </Link>
            ))}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {more.map((m) => (
              <Link key={m.title} href={m.href} className="rounded-lg border border-border p-4 hover:bg-surface">
                <m.icon className="size-4 text-primary" />
                <h3 className="mt-3 text-sm font-semibold">{m.title}</h3>
                <p className="mt-1 text-xs text-muted">{m.text}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-surface/50">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">Indexed liquidity activity</h2>
              <p className="mt-1 text-sm text-muted">The most recent DEX events ingested by the RADAR worker. Empty until real events are indexed.</p>
            </div>
            <Link href="/app/liquidity" className="text-sm text-primary hover:underline">
              Open Liquidity Radar →
            </Link>
          </div>
          <div className="mt-6 rounded-lg border border-border bg-surface">
            <LatestPoolEvents />
          </div>
        </div>
      </section>

      <section id="networks" className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-2xl font-semibold tracking-tight">Supported networks</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Robinhood Chain is RADAR&apos;s priority network. Robinhood Chain is an Ethereum L2 and is separate from Robinhood&apos;s brokerage app. Networks are added through a modular registry; capabilities differ per chain and are shown honestly.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CHAINS.map((c) => (
              <div key={c.slug} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: c.color }} />
                  <span className="font-medium">{c.name}</span>
                  {c.testnet && <span className="rounded bg-warn/15 px-1.5 text-[10px] text-warn">testnet</span>}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-y-1 text-xs text-muted">
                  <dt>Chain ID</dt>
                  <dd className="text-right font-mono text-fg">{c.id}</dd>
                  <dt>Gas token</dt>
                  <dd className="text-right text-fg">{c.nativeCurrency.symbol}</dd>
                  <dt>DEX adapters</dt>
                  <dd className="text-right text-fg">{c.dexes.length ? c.dexes.map((d) => d.name).join(", ") : "Not yet configured"}</dd>
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-2xl font-semibold tracking-tight">How RADAR works</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-4">
            {steps.map(([t, d], i) => (
              <li key={t} className="rounded-lg border border-border p-4">
                <span className="font-mono text-xs text-primary">0{i + 1}</span>
                <h3 className="mt-2 font-semibold">{t}</h3>
                <p className="mt-1 text-sm text-muted">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="faq" className="border-b border-border">
        <div className="mx-auto max-w-3xl px-4 py-16">
          <h2 className="text-2xl font-semibold tracking-tight">Frequently asked questions</h2>
          <Faq />
        </div>
      </section>

      <footer>
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Wordmark />
            <p className="mt-3 max-w-sm text-xs text-muted">RADAR provides blockchain data for research. It is not financial advice and never guarantees that a token or contract is safe.</p>
          </div>
          <div className="grid grid-cols-2 gap-8 text-sm">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">Product</div>
              <Link href="/app" className="block hover:text-primary">Dashboard</Link>
              <Link href="/app/tokens" className="block hover:text-primary">Tokens</Link>
              <Link href="/app/wallets" className="block hover:text-primary">Wallets</Link>
              <Link href="/app/liquidity" className="block hover:text-primary">Liquidity</Link>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">Resources</div>
              <Link href="/app/settings#status" className="block hover:text-primary">System status</Link>
              <a href="#faq" className="block hover:text-primary">FAQ</a>
              <a href="#networks" className="block hover:text-primary">Networks</a>
            </div>
          </div>
        </div>
        <div className="border-t border-border py-4 text-center text-[11px] text-muted">© {new Date().getFullYear()} RADAR</div>
      </footer>
    </div>
  );
}
