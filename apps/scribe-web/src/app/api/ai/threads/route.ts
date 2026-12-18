import { route } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const clientKey = req.cookies.get("scribe_client")?.value;
  if (!clientKey) return { threads: [] };
  return { threads: await prisma.chatThread.findMany({ where: { clientKey }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, title: true, updatedAt: true } }) };
});
