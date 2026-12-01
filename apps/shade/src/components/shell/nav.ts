import { ArrowDownLeft, ArrowUpRight, FileText, Fingerprint, History, LayoutGrid, Link2, Radar, ShieldCheck, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Payments",
    items: [
      { href: "/app", label: "Overview", icon: LayoutGrid, description: "Balances, activity and status" },
      { href: "/app/receive", label: "Receive", icon: ArrowDownLeft, description: "Your reusable private pay link" },
      { href: "/app/send", label: "Send", icon: ArrowUpRight, description: "Pay a stealth identity" },
      { href: "/app/collect", label: "Collect", icon: Radar, description: "Discover and sweep payments" },
    ],
  },
  {
    label: "Merchant",
    items: [
      { href: "/app/requests", label: "Requests", icon: Link2, description: "Reusable payment requests" },
      { href: "/app/invoices", label: "Invoices", icon: FileText, description: "Itemised invoices with tracking" },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/app/history", label: "History", icon: History, description: "Everything you sent and received" },
      { href: "/app/identity", label: "Identity", icon: Fingerprint, description: "Stealth keys and registry" },
      { href: "/app/security", label: "Security", icon: ShieldCheck, description: "Session, backups and data" },
    ],
  },
];

export const allNavItems = navGroups.flatMap((g) => g.items);
