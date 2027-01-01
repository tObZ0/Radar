import type { ReactNode } from "react";
import { SectionShell } from "@/components/site/side-nav";
import { WalletProvider } from "@/components/xlayer/wallet-provider";

const items = [
  { href: "/xlayer", label: "Overview and status" },
  { href: "/xlayer/verify", label: "Read-only verification" },
  { href: "/xlayer/record", label: "Record onchain" },
];
export default function XLayerLayout({ children }: { children: ReactNode }) {
  return (
    <WalletProvider>
      <SectionShell label="X Layer" items={items}>{children}</SectionShell>
    </WalletProvider>
  );
}
