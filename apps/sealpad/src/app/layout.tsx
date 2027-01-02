import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { SiteNav } from '@/components/site-nav';
import { DEFAULT_NETWORK } from '@/lib/site';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import '@/styles/tokens.css';
import '@/styles/layout.css';

export const metadata: Metadata = {
  title: { default: 'Sealpad', template: '%s · Sealpad' },
  description: 'Launch a Solana coin with a post-quantum signature on its terms that anyone can check.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="site-header">
          <div>
            <Link href="/" className="logo"><Logo /></Link>
            <SiteNav />
            <span className="network-note">Launches on {DEFAULT_NETWORK}</span>
          </div>
        </header>
        <main id="main" className="wrap">{children}</main>
        <footer className="site-footer">
          <div className="wrap">
            <span className="logo"><Logo /></span>
            <p>
              A valid seal shows who signed the launch terms. It does not mean the coin is safe, and it
              does not protect holders’ wallets from quantum computers.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
