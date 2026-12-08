import { prisma } from "@radar/db";
import { loadProfile, otherNetworks } from "@radar/dna/server";
import { addressOr400, networkOr404, ok, route } from "@/lib/server/api";
import { profileDto } from "@/lib/server/dto";

export const GET = route<{ chain: string; address: string }>({ rpm: 240 }, async ({ params, ws }) => {
  const n = networkOr404(params.chain);
  const a = addressOr400(params.address);
  const stored = await loadProfile(n.chainId, a);
  const job = await prisma.dnaAnalysis.findFirst({ where: { chainId: n.chainId, address: a }, orderBy: { createdAt: "desc" }, select: { id: true, status: true, error: true, errorCode: true, createdAt: true } });
  const watch = await prisma.dnaWatch.findUnique({ where: { workspaceId_chainId_address: { workspaceId: ws.workspace.id, chainId: n.chainId, address: a } }, select: { id: true } });
  const others = stored ? await otherNetworks(n.chainId, a) : [];
  return ok({ profile: stored ? profileDto(stored.profile, ws, stored.updatedAt) : null, latestJob: job, watchId: watch?.id ?? null, otherNetworks: others });
});
