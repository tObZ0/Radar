import { aiConfigured, can, consumeAiReport, generateAiReport, getCachedAiReport, loadProfile } from "@radar/dna/server";
import { addressOr400, fail, HttpError, networkOr404, ok, requireFeature, route } from "@/lib/server/api";

export const GET = route<{ chain: string; address: string }>({ rpm: 120 }, async ({ params, ws }) => {
  const n = networkOr404(params.chain);
  const stored = await loadProfile(n.chainId, addressOr400(params.address));
  if (!stored) throw new HttpError(404, "NO_PROFILE", "This wallet has not been analysed yet.");
  return ok({ configured: aiConfigured(), allowed: can(ws.workspace.plan, "aiReports", n), report: await getCachedAiReport(stored.profile) });
});

export const POST = route<{ chain: string; address: string }>({ rpm: 10 }, async ({ params, ws }) => {
  const n = networkOr404(params.chain);
  requireFeature(ws, "aiReports", n);
  const stored = await loadProfile(n.chainId, addressOr400(params.address));
  if (!stored) throw new HttpError(404, "NO_PROFILE", "This wallet has not been analysed yet.");
  const cached = await getCachedAiReport(stored.profile);
  if (cached) return ok({ configured: true, allowed: true, report: cached });
  if (!aiConfigured()) return fail(503, "AI_NOT_CONFIGURED", "AI explanations are not configured on this server (ANTHROPIC_API_KEY).");
  // Demo reports are unlocked for evaluation but still metered (they cost real API calls).
  if (!(await consumeAiReport(ws.workspace.id, n.demo ? "PRO" : ws.workspace.plan))) return fail(402, "LIMIT_REACHED", "Daily AI report limit reached.");
  return ok({ configured: true, allowed: true, report: await generateAiReport(stored.profile) });
});
