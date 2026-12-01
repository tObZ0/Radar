import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { Providers } from "@/components/providers";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { StatusBanner } from "@/components/layout/status-banner";

export const metadata: Metadata = {
  title: { default: "DARKPOOL: Private trading on Elysium", template: "%s · DARKPOOL" },
  description: "Submit encrypted orders, get matched in sealed batch auctions, and settle atomically on Elysium. Trade privately. Settle transparently.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#0a0a0d", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh font-sans">
        <Providers>
          <Header />
          <StatusBanner />
          <main>{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
