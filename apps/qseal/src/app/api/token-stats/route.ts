/**
 * GET /api/token-stats?mint=... — market stats from DexScreener's public API.
 * Returns { available: false, reason } when no pair is indexed yet; values are never estimated.
 */
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";

export const runtime = "nodejs";
export const revalidate = 60;

interface DsPair {
  chainId: string;
  dexId: string;
  url: string;
  priceUsd?: string;
  marketCap?: number;
  fdv?: number;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  priceChange?: { h24?: number };
}

export async function GET(req: Request) {
  const mint = new URL(req.url).searchParams.get("mint") ?? "";
  try {
    new PublicKey(mint);
  } catch {
    return NextResponse.json({ available: false, reason: "No valid mint configured" }, { status: 400 });
  }
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${mint}`, { next: { revalidate: 60 } });
    if (!res.ok) return NextResponse.json({ available: false, reason: `Market data unavailable (${res.status})` });
    const body = (await res.json()) as { pairs?: DsPair[] | null };
    const pairs = (body.pairs ?? []).filter((p) => p.chainId === "solana");
    if (pairs.length === 0) return NextResponse.json({ available: false, reason: "No trading pair indexed yet" });
    const top = pairs.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0]!;
    return NextResponse.json({
      available: true,
      priceUsd: top.priceUsd ? Number(top.priceUsd) : null,
      marketCap: top.marketCap ?? top.fdv ?? null,
      liquidityUsd: top.liquidity?.usd ?? null,
      volume24h: top.volume?.h24 ?? null,
      change24h: top.priceChange?.h24 ?? null,
      dex: top.dexId,
      url: top.url,
    });
  } catch (e) {
    return NextResponse.json({ available: false, reason: `Market data unreachable: ${(e as Error).message}` });
  }
}
