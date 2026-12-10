import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Spotlight } from "@/components/motion/Spotlight";
import { SITE_URL, X_HANDLE } from "@/lib/config";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Qseal — Seal your coin for Bitcoin's quantum future", template: "%s · Qseal" },
  description:
    "Qseal is a post-quantum Bitcoin launchpad on Solana. Launch on Pump.fun, pair with WBTC, and seal your coin with a hash-based signature recorded on-chain.",
  openGraph: {
    title: "Qseal",
    description: "Seal your coin for Bitcoin's quantum future.",
    type: "website",
    images: [{ url: "/brand/qseal-banner-1500.png", width: 1500, height: 500, alt: "Qseal: seal your coin for Bitcoin's quantum future" }],
  },
  twitter: {
    card: "summary_large_image",
    site: `@${X_HANDLE}`,
    creator: `@${X_HANDLE}`,
    title: "Qseal",
    description: "Seal your coin for Bitcoin's quantum future.",
    images: ["/brand/qseal-banner-1500.png"],
  },
};

export const viewport: Viewport = { themeColor: "#07090c" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="lattice pointer-events-none fixed inset-x-0 top-0 -z-10 h-[70vh]" aria-hidden />
        <Spotlight />
        <Providers>
          <Header />
          <main>{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
