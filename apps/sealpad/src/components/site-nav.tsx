'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const PAGES = [
  ['/', 'Home'],
  ['/launch', 'Launch'],
  ['/screener', 'Screener'],
  ['/verify', 'Verify'],
  ['/docs', 'Docs'],
] as const;

export function SiteNav() {
  const path = usePathname();
  // Coin pages sit under the Screener.
  const here = path.startsWith('/coin/') ? '/screener' : path;
  return (
    <nav className="site-nav pill" aria-label="Main">
      {PAGES.map(([href, label]) => (
        <Link key={href} href={href} aria-current={here === href ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
