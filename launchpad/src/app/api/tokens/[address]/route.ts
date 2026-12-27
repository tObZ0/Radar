import { syncChain } from "@/server/chain";
import { ensureDemo } from "@/server/demo";
import { route, UserError, zAddress } from "@/server/http";
import { tokenDetail } from "@/server/queries";

export const GET = route(async (_req, p) => {
  await ensureDemo(); await syncChain();
  const t = await tokenDetail(zAddress.parse(p.address));
  if (!t) throw new UserError("No token with this address has been launched here.", 404);
  return t;
});
