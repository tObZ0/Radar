import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Runecast · Bitcoin Runes intelligence", template: "%s · Runecast" },
  description: "Runecast reads every Bitcoin Runes transaction from the blocks themselves: wallets, flows, etchings and smart money, with nothing estimated.",
  applicationName: "Runecast",
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  openGraph: { type: "website", siteName: "Runecast" },
  twitter: { card: "summary_large_image" },
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#0e0e10", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
