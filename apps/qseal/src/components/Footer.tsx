import Link from "next/link";
import { Logo } from "./Logo";
import { XLink } from "./XLink";

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-2">
          <Logo className="text-text" />
          <p className="max-w-sm">Hash-based seals for coins launched on Solana, paired with Bitcoin.</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/launch" className="hover:text-text">Launch</Link>
          <Link href="/token" className="hover:text-text">$QSEAL</Link>
          <Link href="/how-it-works" className="hover:text-text">How it works</Link>
          <Link href="/about" className="hover:text-text">About</Link>
          <Link href="/faq" className="hover:text-text">FAQ</Link>
          <XLink label className="hover:text-text" />
        </div>
      </div>
      <p className="mx-auto max-w-6xl px-4 pb-10 text-xs text-muted/70 sm:px-6">
        Memecoins are highly speculative. A Qseal proves who sealed a coin&apos;s metadata and when; it says nothing about the coin&apos;s value.
      </p>
    </footer>
  );
}
