import { z } from "zod";
import { requireSession } from "@/server/auth";
import { isDemo } from "@/server/config";
import { demoTrade, ensureDemo } from "@/server/demo";
import { getDb } from "@/server/db";
import { body, rateLimit, route, UserError, zAddress, zAmount } from "@/server/http";

const Input = z.object({ token: zAddress, side: z.enum(["buy", "sell"]), amount: zAmount, minOut: zAmount.optional() });
export const POST = route(async (req) => {
  if (!isDemo()) throw new UserError("Trades are sent from your wallet on this network.", 409);
  const { address } = await requireSession();
  await rateLimit(`trade:${address}`, 60, 60);
  const x = await body(req, Input);
  await ensureDemo();
  const r = await (await getDb()).transaction().execute((trx) => demoTrade(trx, { ...x, account: address }));
  return { ...r, quoteAmount: r.quoteAmount.toString(), tokenAmount: r.tokenAmount.toString() };
});
