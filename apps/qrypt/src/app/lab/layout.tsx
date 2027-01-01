import type { ReactNode } from "react";
import { SectionShell } from "@/components/site/side-nav";

const items = [
  { href: "/lab/keys", label: "Generate keys" },
  { href: "/lab/sign", label: "Sign" },
  { href: "/lab/verify", label: "Verify" },
  { href: "/lab/playground", label: "Playground" },
  { href: "/lab/history", label: "History" },
];
export default function LabLayout({ children }: { children: ReactNode }) {
  return <SectionShell label="Security Lab" items={items}>{children}</SectionShell>;
}
