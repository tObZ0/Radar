import { z } from "zod";
import { audit, enqueueJob } from "@scribe/db";
import { isBitcoinAddress } from "@scribe/core";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { signerHealth } from "@/lib/server/signer";

export const dynamic = "force-dynamic";
export const POST = route(async ({ req, admin, ip }) => {
  const input = await body(req, z.object({ label: z.string().trim().min(1).max(60), address: z.string().trim().max(100), role: z.enum(["TREASURY", "RESERVE", "OPERATIONS"]).default("TREASURY"), signerManaged: z.boolean().default(false) }));
  if (!isBitcoinAddress(input.address)) throw new ApiError(400, "Not a valid Bitcoin address");
  if (input.signerManaged) {
    if (await prisma.treasuryWallet.findFirst({ where: { signerManaged: true } })) throw new ApiError(409, "A signer-managed wallet already exists");
    const h = await signerHealth();
    if (!h.ok || !h.address) throw new ApiError(409, `The signing service must be running with a key to register its wallet${h.error ? ` (${h.error})` : ""}`);
    if (h.address !== input.address) throw new ApiError(409, `The signing service controls ${h.address}, not this address`);
  }
  const w = await prisma.treasuryWallet.create({ data: input }).catch((e: { code?: string }) => {
    if (e.code === "P2002") throw new ApiError(409, "This address is already registered");
    throw e;
  });
  await enqueueJob(prisma, "sync_treasury", {}, { createdBy: admin!.username, dedupeKey: `sync_treasury:wallet:${w.id}` });
  await audit(prisma, admin!.username, "treasury.wallet_add", w.id, input, ip);
  return { wallet: w };
}, { admin: true });
