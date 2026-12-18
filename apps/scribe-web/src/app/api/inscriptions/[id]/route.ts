import { route, ApiError } from "@/lib/server/http";
import { inscriptionDetail } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route<{ id: string }>(async ({ params }) => {
  const id = params.id.toLowerCase();
  if (!/^[0-9a-f]{64}i\d+$/.test(id)) throw new ApiError(400, "Inscription id must look like <txid>i<index>");
  const d = await inscriptionDetail(id);
  if (!d) throw new ApiError(404, "No inscription with this id");
  return d;
});
