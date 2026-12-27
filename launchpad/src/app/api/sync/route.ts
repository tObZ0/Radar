import { isDemo } from "@/server/config";
import { syncChain, syncStatus } from "@/server/chain";
import { clientIp, rateLimit, route } from "@/server/http";

// Called by the app after a confirmed transaction so its result shows up at once.
export const POST = route(async (req) => {
  if (isDemo()) return { cursor: 0 };
  await rateLimit(`sync:${clientIp(req)}`, 120, 60);
  await syncChain({ force: true });
  return syncStatus;
});
