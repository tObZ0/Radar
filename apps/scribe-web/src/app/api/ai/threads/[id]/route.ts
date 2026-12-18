import { route, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
async function own(req: import("next/server").NextRequest, id: string) {
  const clientKey = req.cookies.get("scribe_client")?.value;
  const t = clientKey ? await prisma.chatThread.findFirst({ where: { id, clientKey } }) : null;
  if (!t) throw new ApiError(404, "Thread not found");
  return t;
}
export const GET = route<{ id: string }>(async ({ req, params }) => {
  const t = await own(req, params.id);
  return { thread: t, messages: await prisma.chatMessage.findMany({ where: { threadId: t.id }, orderBy: { createdAt: "asc" } }) };
});
export const DELETE = route<{ id: string }>(async ({ req, params }) => {
  const t = await own(req, params.id);
  await prisma.chatThread.delete({ where: { id: t.id } });
  return { ok: true };
});
