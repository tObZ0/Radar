import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument" });
const sans = Geist({ subsets: ["latin"], variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3100"),
  title: { default: "Sealpay · Money that arrives like a letter", template: "%s · Sealpay" },
  description: "Send USDC, SOL, ETH or BTC to anyone with a link. They break the seal and it's theirs: no account, no app, nothing held by us.",
  openGraph: { type: "website", siteName: "Sealpay" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#0d0b0a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh overflow-x-hidden"><Providers>{children}</Providers></body>
    </html>
  );
}
