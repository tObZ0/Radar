import { route, ApiError } from "@/lib/server/http";
import { runeDetail } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route<{ id: string }>(async ({ params }) => {
  const d = await runeDetail(params.id);
  if (!d) throw new ApiError(404, "Scribe has not seen this rune. It is added when it is etched or becomes active in an indexed block.");
  return d;
});
