import { z } from "zod";
import { getAddress } from "viem";
import { requireSession } from "@/server/auth";
import { isDemo, permitKeys } from "@/server/config";
import { demoLaunch, ensureDemo } from "@/server/demo";
import { getDb } from "@/server/db";
import { body, rateLimit, route, UserError, zAddress, zHex } from "@/server/http";

const Input = z.object({
  permitId: zHex(32), signature: zHex(3309),
  terms: z.object({
    creator: zAddress.transform((a) => getAddress(a)), kind: z.number().int().min(0).max(2), name: z.string().max(64), symbol: z.string().max(16), metadataHash: zHex(32), quote: zAddress.transform((a) => getAddress(a)),
    target: z.string().regex(/^\d{1,40}$/), buyTaxBps: z.number().int().min(0).max(65535), sellTaxBps: z.number().int().min(0).max(65535), maxSharesPerWallet: z.number().int().min(0).max(4294967295), salt: zHex(32),
  }),
});
export const POST = route(async (req) => {
  if (!isDemo()) throw new UserError("Launches are sent from your wallet on this network.", 409);
  const { address } = await requireSession();
  await rateLimit(`launch:${address}`, 15, 3600);
  const x = await body(req, Input);
  await ensureDemo(); await permitKeys();
  const db = await getDb();
  const t = await db.transaction().execute((trx) => demoLaunch(trx, { ...x, account: address }));
  return { token: getAddress(t.address), txHash: t.tx_hash };
});
