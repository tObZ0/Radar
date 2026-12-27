import { syncChain } from "@/server/chain";
import { ensureDemo } from "@/server/demo";
import { queryAddress, route } from "@/server/http";
import { creatorDashboard } from "@/server/queries";

export const GET = route(async (req) => { const a = queryAddress(req); await ensureDemo(); await syncChain(); return creatorDashboard(a); });
