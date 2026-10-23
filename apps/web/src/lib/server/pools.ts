import "server-only";
import { prisma, type Pool, type Token } from "@radar/db";

export type TokenLite = Pick<Token, "address" | "symbol" | "name" | "decimals">;

/** Attach token metadata to pool rows in one query. */
export async function withTokens<T extends Pick<Pool, "chainId" | "token0" | "token1">>(rows: T[]) {
  const keys = [...new Set(rows.flatMap((r) => [`${r.chainId}:${r.token0}`, `${r.chainId}:${r.token1}`]))];
  const tokens = keys.length
    ? await prisma.token.findMany({ where: { OR: keys.map((k) => ({ chainId: Number(k.split(":")[0]), address: k.split(":")[1]! })) }, select: { chainId: true, address: true, symbol: true, name: true, decimals: true } })
    : [];
  const m = new Map(tokens.map((t) => [`${t.chainId}:${t.address}`, t]));
  return rows.map((r) => ({ ...r, token0Meta: m.get(`${r.chainId}:${r.token0}`) ?? null, token1Meta: m.get(`${r.chainId}:${r.token1}`) ?? null }));
}
