import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/header";

export const metadata: Metadata = {
  title: "Stockpot — Launch a token. Fill its stockpot.",
  description:
    "A utility token launchpad on Robinhood Chain. Every trade's fees buy a basket of Stock Tokens and pay it to the token's loyal holders every hour.",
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
                Stock Tokens are tokenized instruments with their own issuer terms and may be restricted in some
                jurisdictions. Payouts that a Stock Token refuses to deliver stay claimable in the vault. Nothing here is
                investment advice; tokens launched here are not shares in any company.
              </p>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
