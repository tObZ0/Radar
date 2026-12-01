import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: { default: "SHADE — Private payments on Elysium", template: "%s · SHADE" },
  description:
    "Non-custodial stealth payments on Elysium. Reusable payment links, private invoices and ERC-5564 stealth addresses, computed entirely in your browser.",
  applicationName: "SHADE",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://shadeapp.xyz"),
  openGraph: {
    title: "SHADE — Be paid. Stay unseen.",
    description: "Private payments on Elysium. One link, a fresh address for every payment. Non-custodial, ERC-5564.",
    images: [{ url: "/brand/x-banner@2x.png", width: 3000, height: 1000, alt: "SHADE — Be paid. Stay unseen." }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    site: "@shadeapp_",
    creator: "@shadeapp_",
    title: "SHADE — Be paid. Stay unseen.",
    description: "Private payments on Elysium. One link, a fresh address for every payment.",
    images: ["/brand/x-banner@2x.png"],
  },
  referrer: "no-referrer",
};

export const viewport: Viewport = { themeColor: "#050506", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
