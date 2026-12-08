import "server-only";
import { prisma } from "@radar/db";
import { HttpError } from "./api";

export async function ownChannel(id: string, workspaceId: string) {
  const c = await prisma.dnaChannel.findFirst({ where: { id, workspaceId } });
  if (!c) throw new HttpError(404, "NOT_FOUND", "Channel not found");
  return c;
}
