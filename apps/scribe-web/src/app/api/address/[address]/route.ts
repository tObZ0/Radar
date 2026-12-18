import { route, ApiError } from "@/lib/server/http";
import { addressDetail } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route<{ address: string }>(async ({ params }) => {
  const d = await addressDetail(decodeURIComponent(params.address));
  if (!d) throw new ApiError(400, "Not a valid Bitcoin address");
  return d;
});
