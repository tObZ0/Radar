import { z } from "zod";
import { requireSession } from "@/server/auth";
import { isDemo } from "@/server/config";
import { demoClaimDividends, demoClaimFees } from "@/server/demo";
import { getDb } from "@/server/db";
import { body, rateLimit, route, UserError, zAddress } from "@/server/http";

const Input = z.object({ token: zAddress, type: z.enum(["dividends", "fees"]) });
export const POST = route(async (req) => {
  if (!isDemo()) throw new UserError("Claims are sent from your wallet on this network.", 409);
  const { address } = await requireSession();
  await rateLimit(`claim:${address}`, 30, 60);
  const x = await body(req, Input);
  const r = await (await getDb()).transaction().execute((trx) => (x.type === "dividends" ? demoClaimDividends : demoClaimFees)(trx, x.token, address));
  return { amount: r.amount.toString(), txHash: r.txHash };
});
