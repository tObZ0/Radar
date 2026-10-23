import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/radar/providers";
import { themeScript } from "@/components/radar/theme";

export const metadata: Metadata = {
  title: { default: "RADAR — See what's moving onchain", template: "%s · RADAR" },
  description: "Multichain DeFi intelligence: investigate tokens, wallets, liquidity, contracts and deployers across EVM networks, with Robinhood Chain first.",
  icons: { icon: "/brand/radar-icon.svg" },
};

export const viewport: Viewport = { themeColor: "#0f1210", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
