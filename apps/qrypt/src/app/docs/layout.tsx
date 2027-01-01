import type { ReactNode } from "react";
import { SectionShell } from "@/components/site/side-nav";

const items = [
  { href: "/docs", label: "Getting started" },
  { href: "/docs/algorithms", label: "Algorithms" },
  { href: "/docs/keys", label: "Keys" },
  { href: "/docs/signing", label: "Signing" },
  { href: "/docs/verifying", label: "Verifying" },
  { href: "/docs/x-layer", label: "X Layer" },
  { href: "/docs/contract", label: "Solidity contract" },
  { href: "/docs/formats", label: "File formats" },
  { href: "/docs/errors", label: "Error handling" },
  { href: "/security", label: "Security and limitations" },
];
export default function DocsLayout({ children }: { children: ReactNode }) {
  return <SectionShell label="Documentation" items={items}><article className="prose-docs">{children}</article></SectionShell>;
}
