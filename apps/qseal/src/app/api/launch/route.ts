/**
 * POST /api/launch — build an unsigned Pump.fun "create" transaction.
 *
 * Uses PumpPortal's local-transaction API, which returns a serialized VersionedTransaction
 * that calls the Pump.fun program (create + optional dev buy). Nothing is signed here:
 * the browser adds the Qseal memo, signs with the mint keypair and the user's wallet.
 *
 * To integrate the Pump.fun program directly instead (no third-party builder), replace the
 * fetch below with an Anchor client for program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P
 * and return the same base64 transaction shape.
 */
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { LIMITS } from "@/lib/config";

export const runtime = "nodejs";

const ENDPOINT = process.env.PUMP_TX_ENDPOINT || "https://pumpportal.fun/api/trade-local";

function isPubkey(s: unknown): s is string {
  if (typeof s !== "string") return false;
  try {
    new PublicKey(s);
    return true;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected JSON body" }, { status: 400 });
  }

  const { publicKey, mint, name, symbol, uri } = b;
  const devBuySol = Number(b.devBuySol ?? 0);

  if (!isPubkey(publicKey) || !isPubkey(mint)) return NextResponse.json({ error: "Invalid public key" }, { status: 400 });
  if (typeof name !== "string" || !name || name.length > LIMITS.name) return NextResponse.json({ error: "Invalid name" }, { status: 400 });
  if (typeof symbol !== "string" || !symbol || symbol.length > LIMITS.symbol) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  if (typeof uri !== "string" || !/^https?:\/\//.test(uri)) return NextResponse.json({ error: "Invalid metadata URI" }, { status: 400 });
  if (!Number.isFinite(devBuySol) || devBuySol < 0 || devBuySol > 50) return NextResponse.json({ error: "Dev buy must be 0–50 SOL" }, { status: 400 });

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        publicKey,
        action: "create",
        tokenMetadata: { name, symbol, uri },
        mint,
        denominatedInSol: "true",
        amount: devBuySol,
        slippage: 10,
        priorityFee: 0.0005,
        pool: "pump",
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return NextResponse.json({ error: `Launch builder rejected the request (${res.status}) ${text.slice(0, 200)}` }, { status: 502 });
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    return NextResponse.json({ transaction: bytes.toString("base64") });
  } catch (e) {
    return NextResponse.json({ error: `Launch builder unreachable: ${(e as Error).message}` }, { status: 502 });
  }
}
