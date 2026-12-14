import Link from "next/link";
import { WaxSeal } from "./seal";
import { CLUSTER } from "@/lib/config";

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5">
      <WaxSeal size={30} />
      <span className="font-serif text-[26px] leading-none tracking-tight">Sealpay</span>
    </Link>
  );
}

export function Nav() {
  return (
    <>
    {CLUSTER === "devnet" && <div className="bg-brass/15 py-1 text-center font-mono text-[10px] uppercase tracking-[.2em] text-brass">Devnet · test money only</div>}
    <header className="relative z-20 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
      <Logo />
      <nav className="flex items-center gap-1 text-sm text-muted sm:gap-4">
        <Link href="/#how" className="hidden px-2 py-1 hover:text-ink sm:inline">How it works</Link>
        <Link href="/#safety" className="hidden px-2 py-1 hover:text-ink sm:inline">Safety</Link>
        <Link href="/sent" className="px-2 py-1 hover:text-ink">Sent</Link>
        <Link href="/send" className="ml-1 rounded-full bg-wax px-4 py-2 font-medium text-ink hover:bg-wax-hi">Send money</Link>
      </nav>
    </header>
    </>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto mt-24 max-w-6xl border-t border-line px-6 py-10 text-sm text-faint">
      <div className="flex flex-col justify-between gap-6 sm:flex-row">
        <div className="max-w-md">
          <Logo />
          <p className="mt-3">Money that arrives like a letter. Sealpay is open, non-custodial software: funds sit on-chain in each envelope, never with us.</p>
        </div>
        <div className="flex gap-8">
          <div className="space-y-2"><div className="eyebrow">Product</div><Link href="/send" className="block hover:text-ink">Send</Link><Link href="/sent" className="block hover:text-ink">Your envelopes</Link></div>
          <div className="space-y-2"><div className="eyebrow">Learn</div><Link href="/#how" className="block hover:text-ink">How it works</Link><Link href="/#safety" className="block hover:text-ink">Safety</Link></div>
        </div>
      </div>
      <div className="mt-10 font-mono text-[11px] uppercase tracking-[.18em]">Solana · Base · Bitcoin · No account to receive</div>
    </footer>
  );
}
