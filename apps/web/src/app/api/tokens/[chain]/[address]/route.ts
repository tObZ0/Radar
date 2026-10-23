import { z } from "zod";
import { analyzeToken, getClient } from "@radar/core";
import { prisma } from "@radar/db";
import { ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { addressParam, chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const params = z.object({ chain: chainParam, address: addressParam });

/** GET /api/tokens/:chain/:address — full token intelligence report from RPC, DEX pools and explorer. */
export const GET = route<{ chain: string; address: string }>({ rpm: 30 }, async ({ params: p }) => {
  const { chain, address } = params.parse(p);
  const report = await cached(`token:${chain.id}:${address}`, 60_000, () => analyzeToken(chain, getClient(chain), address));
  // Persist token metadata + analysis snapshot (best-effort; not required to serve the response).
  void prisma.token
    .upsert({
      where: { chainId_address: { chainId: chain.id, address: address.toLowerCase() } },
      create: { chainId: chain.id, address: address.toLowerCase(), name: report.metadata.name, symbol: report.metadata.symbol, decimals: report.metadata.decimals, totalSupply: report.metadata.totalSupply, verified: report.contract.available ? report.contract.value.verified : null },
      update: { name: report.metadata.name, symbol: report.metadata.symbol, totalSupply: report.metadata.totalSupply },
    })
    .catch(() => {});
  if (report.risk.available) {
    const r = report.risk.value;
    void prisma.contractAnalysis.create({ data: { chainId: chain.id, address: address.toLowerCase(), score: r.score.value, report: JSON.parse(JSON.stringify(r)) } }).catch(() => {});
  }
  const { contract, ...rest } = report;
  // Strip bulky source code from the payload.
  const slimContract = contract.available ? { ...contract, value: { ...contract.value, sourceCode: undefined, abi: undefined } } : contract;
  return ok({ ...rest, contract: slimContract }, { generatedAt: report.generatedAt });
});
