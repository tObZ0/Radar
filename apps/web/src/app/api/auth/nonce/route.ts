import { ok, route } from "@/lib/server/api";
import { issueNonce } from "@/lib/server/auth";

export const dynamic = "force-dynamic";
/** POST /api/auth/nonce — single-use SIWE nonce (10 min TTL). */
export const POST = route({ rpm: 20 }, async () => ok({ nonce: await issueNonce() }));
