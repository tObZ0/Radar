import { z } from "zod";
import { analyzeContract, getClient, withExplorer } from "@radar/core";
import { prisma } from "@radar/db";
import { ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { addressParam, chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const params = z.object({ chain: chainParam, address: addressParam });

/** GET /api/contracts/:chain/:address — evidence-based contract risk findings. Persists each analysis. */
export const GET = route<{ chain: string; address: string }>({ rpm: 20 }, async ({ params: p }) => {
  const { chain, address } = params.parse(p);
  const data = await cached(`contract:${chain.id}:${address}`, 120_000, async () => {
    const info = await withExplorer(chain, (pr) => pr.contractInfo(address)).catch((e: Error) => ({ error: e.message }));
    const verifiedAbi = "data" in info ? info.data.abi : undefined;
    const report = await analyzeContract(chain, getClient(chain), address, { verifiedAbi, goplus: process.env.GOPLUS_ENABLED !== "false" && chain.features.mainnet });
    const contract = "data" in info ? { available: true as const, provider: info.provider, ...info.data, abi: undefined, sourceCode: undefined } : { available: false as const, reason: info.error };
    await prisma.contractAnalysis.create({ data: { chainId: chain.id, address: address.toLowerCase(), score: report.score.value, report: JSON.parse(JSON.stringify(report)) } }).catch(() => {});
    return { report, contract };
  });
  const history = await prisma.contractAnalysis.findMany({ where: { chainId: chain.id, address: address.toLowerCase() }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, score: true, createdAt: true } });
  return ok({ ...data, history });
});
