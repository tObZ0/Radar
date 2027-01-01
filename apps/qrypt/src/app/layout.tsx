import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/jetbrains-mono";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Footer } from "@/components/site/footer";
import { Nav } from "@/components/site/nav";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

// Every response carries its own CSP nonce (see middleware.ts), so pages cannot be prerendered.
export const dynamic = "force-dynamic";

const description = "Generate, sign and verify post-quantum signatures in your browser, and check them on X Layer Testnet. ML-DSA-65 and SLH-DSA-SHA2-128s.";
export const metadata: Metadata = {
  title: { default: "QRYPT: making post-quantum security usable", template: "%s | QRYPT" },
  description,
  openGraph: { title: "QRYPT", description, type: "website" },
};
export const viewport: Viewport = { themeColor: "#08080b" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only z-50 rounded-lg bg-violet px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
        <SessionProvider>
          <Nav />
          <main id="main">{children}</main>
          <Footer />
        </SessionProvider>
      </body>
    </html>
  );
}
