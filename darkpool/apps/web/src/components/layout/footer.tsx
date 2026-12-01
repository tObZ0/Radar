import Link from "next/link";
import { LogoMark } from "../logo";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto flex max-w-[1480px] flex-col gap-4 px-4 py-8 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2"><LogoMark className="size-4" /> DARKPOOL. Private order matching, transparent settlement on Elysium.</div>
        <div className="flex flex-wrap gap-4">
          <Link href="/docs#trust" className="hover:text-fg">Trust model</Link>
          <Link href="/docs#public" className="hover:text-fg">What is public</Link>
          <Link href="/docs#limitations" className="hover:text-fg">Known limitations</Link>
          <span className="text-faint">Not anonymity. No investment advice.</span>
        </div>
      </div>
    </footer>
  );
}
