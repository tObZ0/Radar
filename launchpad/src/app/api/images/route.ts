import { LIMITS } from "@/lib/validation";
import { requireSession } from "@/server/auth";
import { rateLimit, route, UserError } from "@/server/http";
import { storeImage } from "@/server/launch-image";

export const POST = route(async (req) => {
  const { address } = await requireSession();
  await rateLimit(`image:${address}`, 20, 3600);
  if (!req.headers.get("content-type")?.startsWith("image/")) throw new UserError("Send an image file.", 415);
  if (Number(req.headers.get("content-length") ?? 0) > LIMITS.imageBytes) throw new UserError("Use an image under 200 KB.", 413);
  return { hash: await storeImage(Buffer.from(await req.arrayBuffer())) };
});
