import { requireSession } from "@/server/auth";
import { ensureDemo } from "@/server/demo";
import { body, rateLimit, route } from "@/server/http";
import { issuePermit } from "@/server/launch";
import { launchSchema } from "@/lib/validation";

export const maxDuration = 30;
export const POST = route(async (req) => {
  const { address } = await requireSession();
  await rateLimit(`permit:${address}`, 15, 3600);
  await ensureDemo();
  return issuePermit(address, await body(req, launchSchema));
});
