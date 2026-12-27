import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Header } from "@/components/header";
import { Providers } from "@/components/providers";
import "./globals.css";

const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
const description = "Describe a token idea to Sprylo. It writes the name and story, draws a pixel avatar and creates an AI agent anyone can chat with. Then launch it on Pons.";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "Sprylo: launch a token, meet its pixel agent", template: "%s · Sprylo" },
  description,
  openGraph: { siteName: "Sprylo", type: "website", title: "Sprylo", description },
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
          </footer>
        </Providers>
      </body>
    </html>
  );
}
