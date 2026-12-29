import Link from "next/link";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Header } from "@/components/header";
import { Providers } from "@/components/providers";
import { SITE_URL, X_URL } from "@/lib/config";
import "./globals.css";

const description = "Describe a token idea to Sprylo. It writes the name and story, draws a pixel avatar and creates an AI agent anyone can chat with. Then launch it on Pons.";

const OG = [{ url: "/og.png", width: 1200, height: 630, alt: "Every token gets a story. Every story gets a pixel agent." }];

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Sprylo: launch a token, meet its pixel agent", template: "%s · Sprylo" },
  description,
  openGraph: { siteName: "Sprylo", type: "website", title: "Sprylo", description, images: OG },
  twitter: { card: "summary_large_image", site: "@sprylo_ai", images: OG },
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-lime focus:px-4 focus:py-2">Skip to content</a>
        <Providers>
          <Header />
          <main id="main" className="flex-1">{children}</main>
          <footer className="mx-auto w-full max-w-[1392px] px-4 pb-8 pt-14 text-[13px] leading-5 text-muted sm:px-8">
            Sprylo designs tokens and their agents. Launches happen on Pons, a separate service. Agents are AI characters, and nothing here is financial advice.
            <nav aria-label="Footer" className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-medium text-body">
              <Link href="/terms" className="py-1 hover:underline">Terms</Link>
              <Link href="/privacy" className="py-1 hover:underline">Privacy</Link>
              {X_URL && <a href={X_URL} target="_blank" rel="noopener noreferrer" className="py-1 hover:underline">Sprylo on X</a>}
            </nav>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
