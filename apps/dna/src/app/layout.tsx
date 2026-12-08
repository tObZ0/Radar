import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { MobileNav, Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";

export const metadata: Metadata = {
  title: { default: "Wallet DNA", template: "%s · Wallet DNA" },
  description: "On-chain behavioral intelligence: how a wallet trades, explained from its own transactions.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <div className="flex min-h-screen">
            <Sidebar />
            <div className="flex min-w-0 flex-1 flex-col">
              <MobileNav />
              <Topbar />
              <main className="mx-auto w-full max-w-[1480px] flex-1 px-5 py-5">{children}</main>
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
