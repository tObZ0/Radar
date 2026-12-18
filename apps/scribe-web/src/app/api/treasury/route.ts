import { route } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { treasuryOverview } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
/** Public treasury record: wallets, policy, proposals and their outcomes, transactions. */
export const GET = route(async () => {
  const [overview, proposals, txs, revenue] = await Promise.all([
    treasuryOverview(),
    prisma.treasuryProposal.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { approvals: { select: { decision: true, createdAt: true, note: true } } } }),
    prisma.treasuryTx.findMany({ orderBy: [{ time: "desc" }], take: 100 }),
    prisma.revenueSource.findMany({ orderBy: { createdAt: "asc" } }),
  ]);
  return { ...overview, proposals, txs, revenue };
});
