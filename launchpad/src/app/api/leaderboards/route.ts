import { syncChain } from "@/server/chain";
import { ensureDemo } from "@/server/demo";
import { route } from "@/server/http";
import { leaderboards } from "@/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async () => { await ensureDemo(); await syncChain(); return leaderboards(); });
