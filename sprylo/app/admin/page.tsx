import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminLogin, AdminTokens } from "@/components/admin";
import { adminEnabled, isAdmin } from "@/lib/server/admin";
import { listForAdmin } from "@/lib/server/repo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function Admin() {
  if (!adminEnabled()) notFound();
  if (!(await isAdmin())) return <AdminLogin />;
  return <AdminTokens tokens={await listForAdmin()} />;
}
