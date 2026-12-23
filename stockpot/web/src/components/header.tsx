import Link from "next/link";
import { Wordmark } from "./logo";
import { ConnectButton } from "./connect";
import { chain } from "@/lib/config";

export function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
        <Link href="/" aria-label="Stockpot home">
          <Wordmark />
        </Link>
        <nav className="hidden items-center gap-6 text-sm font-medium text-muted sm:flex">
          <Link href="/#explore" className="hover:text-ink">Explore</Link>
          <Link href="/#how" className="hover:text-ink">How it works</Link>
          <Link href="/rewards" className="hover:text-ink">Rewards</Link>
          <Link href="/launch" className="hover:text-ink">Launch</Link>
        </nav>
        <div className="flex items-center gap-3">
          {chain.testnet && (
            <span className="hidden rounded-full bg-gold-soft px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide text-[#7a5c12] md:inline">
              {chain.name}
            </span>
          )}
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
