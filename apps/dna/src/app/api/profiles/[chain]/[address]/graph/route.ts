import { loadProfile } from "@radar/dna/server";
import { addressOr400, HttpError, networkOr404, ok, requireFeature, route } from "@/lib/server/api";

export const GET = route<{ chain: string; address: string }>({ rpm: 120 }, async ({ params, ws }) => {
  const n = networkOr404(params.chain);
  requireFeature(ws, "relationshipGraph", n);
  const stored = await loadProfile(n.chainId, addressOr400(params.address));
  if (!stored) throw new HttpError(404, "NO_PROFILE", "This wallet has not been analysed yet.");
  return ok({ graph: stored.profile.relationships, wallet: stored.profile.wallet, network: n.slug, dataMode: stored.profile.dataMode, generatedAt: stored.profile.generatedAt, coverage: stored.profile.quality.coverage });
});
