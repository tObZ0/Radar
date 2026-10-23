import { z } from "zod";
import { formatUnits } from "viem";
import { decodeLog, getClient } from "@radar/core";
import { prisma } from "@radar/db";
import { HttpError, ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { chainParam, txHashParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
const params = z.object({ chain: chainParam, hash: txHashParam });

const ser = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

/** GET /api/transactions/:chain/:hash — transaction, receipt and RADAR-decoded logs. */
export const GET = route<{ chain: string; hash: string }>({ rpm: 60 }, async ({ params: p }) => {
  const { chain, hash } = params.parse(p);
  const client = getClient(chain);
  const data = await cached(`tx:${chain.id}:${hash}`, 30_000, async () => {
    const tx = await client.getTransaction({ hash }).catch(() => null);
    if (!tx) throw new HttpError(404, "TX_NOT_FOUND", `Transaction not found on ${chain.name}`);
    const [receipt, block] = await Promise.all([
      client.getTransactionReceipt({ hash }).catch(() => null),
      tx.blockNumber != null ? client.getBlock({ blockNumber: tx.blockNumber }) : null,
    ]);
    const logs = (receipt?.logs ?? []).map((l) => ({ address: l.address, logIndex: l.logIndex, topic0: l.topics[0] ?? null, decoded: ser(decodeLog(l)) }));
    const tokens = [...new Set(logs.filter((l) => l.decoded?.type === "transfer").map((l) => l.address.toLowerCase()))];
    const meta = tokens.length ? await prisma.token.findMany({ where: { chainId: chain.id, address: { in: tokens } }, select: { address: true, symbol: true, decimals: true } }) : [];
    return {
      chain: { id: chain.id, slug: chain.slug, name: chain.name, symbol: chain.nativeCurrency.symbol },
      hash,
      status: receipt ? receipt.status : "pending",
      blockNumber: tx.blockNumber?.toString() ?? null,
      timestamp: block ? Number(block.timestamp) : null,
      from: tx.from,
      to: tx.to,
      contractCreated: receipt?.contractAddress ?? null,
      value: tx.value.toString(),
      valueFormatted: formatUnits(tx.value, chain.nativeCurrency.decimals),
      gasUsed: receipt?.gasUsed.toString() ?? null,
      effectiveGasPrice: receipt?.effectiveGasPrice?.toString() ?? null,
      feeFormatted: receipt?.effectiveGasPrice ? formatUnits(receipt.gasUsed * receipt.effectiveGasPrice, chain.nativeCurrency.decimals) : null,
      methodId: tx.input.length >= 10 ? tx.input.slice(0, 10) : null,
      nonce: tx.nonce,
      logs,
      tokenMeta: meta,
      explorerUrl: `${chain.explorerUrl}/tx/${hash}`,
    };
  });
  return ok(data, { source: `${chain.name} RPC` });
});
