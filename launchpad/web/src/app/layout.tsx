import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/lib/providers";
import { Shell } from "@/components/shell";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Nocturne · Private token launches on Elysium", template: "%s · Nocturne" },
  description: "Fund and deploy tokens on Elysium without exposing your primary wallet, with a publicly verifiable developer bond.",
  referrer: "no-referrer",
  metadataBase: new URL("https://www.nocturnelaunch.xyz"),
  twitter: { card: "summary_large_image", site: "@launch_nocturne", creator: "@launch_nocturne" },
  openGraph: { siteName: "Nocturne", url: "https://www.nocturnelaunch.xyz", type: "website" },
};

export const viewport: Viewport = { themeColor: "#08080A", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="font-sans">
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
