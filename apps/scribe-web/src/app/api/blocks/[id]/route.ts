import { route, ApiError } from "@/lib/server/http";
import { blockDetail } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route<{ id: string }>(async ({ params }) => {
  if (!/^\d{1,7}$/.test(params.id) && !/^[0-9a-f]{64}$/i.test(params.id)) throw new ApiError(400, "Block id must be a height or a 64-character hash");
  const d = await blockDetail(params.id.toLowerCase());
  if (!d) throw new ApiError(404, "Block not found");
  return d;
});
