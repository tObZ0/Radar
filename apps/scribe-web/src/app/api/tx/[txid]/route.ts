import { route, ApiError } from "@/lib/server/http";
import { txDetail } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route<{ txid: string }>(async ({ params }) => {
  if (!/^[0-9a-f]{64}$/i.test(params.txid)) throw new ApiError(400, "txid must be 64 hex characters");
  return txDetail(params.txid.toLowerCase());
});
