import { route } from "@/lib/server/http";
import { agentStatus } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async ({ admin }) => {
  const a = await agentStatus();
  return { state: a.state, online: a.online, paused: a.paused, indexedHeight: a.indexedHeight, tipHeight: a.tipHeight, currentActivity: a.currentActivity, lastHeartbeat: a.lastHeartbeat, admin: admin?.username ?? null };
}, { limit: { key: "status", max: 240, windowSec: 60 } });
