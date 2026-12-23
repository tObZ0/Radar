import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/header";
import { PITCH, SITE_URL } from "@/lib/config";

const DESCRIPTION =
  "A token launchpad on Robinhood Chain. Half of every trading fee fills the token's pot, and every hour the pot pays its top 100 loyal holders in ZEC, sent to shielded Zcash addresses.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `Stockpot — ${PITCH}`,
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Stockpot",
    title: `Stockpot — ${PITCH}`,
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    site: "@Spot_hood",
    title: `Stockpot — ${PITCH}`,
    description: DESCRIPTION,
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <Providers>
          <Header />
          <main>{children}</main>
          <footer className="mt-24 border-t border-line">
            <div className="mx-auto max-w-6xl space-y-2 px-5 py-8 text-xs leading-relaxed text-muted">
              <p>
                Stockpot is an independent project built on Robinhood Chain. It is not affiliated with, endorsed by or
                operated by Robinhood.
              </p>
              <p>
                Stockpot pays holder rewards in ZEC. It is not affiliated with, endorsed by or connected to Zcash, the Electric
                Coin Company or the Zcash Foundation.
              </p>
              <p>
                Rewards depend on trading volume and are not guaranteed. ZEC amounts follow the exchange rate at payment time.
                Stockpot never asks for a seed phrase or private key. Nothing here is investment advice; tokens launched here are
                not shares in any company.
              </p>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
