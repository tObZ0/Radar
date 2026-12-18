import { audit } from "@scribe/db";
import { route, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const DELETE = route<{ id: string }>(async ({ params, admin, ip }) => {
  const w = await prisma.treasuryWallet.findUnique({ where: { id: params.id } });
  if (!w) throw new ApiError(404, "Wallet not found");
  const live = await prisma.treasuryProposal.count({ where: { status: { in: ["APPROVED", "EXECUTING"] } } });
  if (w.signerManaged && live) throw new ApiError(409, "Resolve approved or executing proposals before removing the signer wallet");
  await prisma.treasuryWallet.delete({ where: { id: w.id } });
  await audit(prisma, admin!.username, "treasury.wallet_remove", w.id, { address: w.address }, ip);
  return { ok: true };
}, { admin: true });
