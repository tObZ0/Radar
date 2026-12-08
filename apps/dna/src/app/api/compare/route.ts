import { z } from "zod";
import { compareProfiles, type DnaProfile } from "@radar/dna";
import { loadProfile } from "@radar/dna/server";
import { addressOr400, HttpError, networkOr404, ok, parseQuery, requireFeature, route } from "@/lib/server/api";

/** ?w=network:address,network:address (2–4 wallets) */
export const GET = route({ rpm: 60 }, async ({ req, ws }) => {
  const { w } = parseQuery(req, z.object({ w: z.string().min(3).max(400) }));
  const refs = w.split(",").map((x) => x.trim()).filter(Boolean);
  if (refs.length < 2 || refs.length > 4) throw new HttpError(400, "INVALID_INPUT", "Compare 2 to 4 wallets.");
  const parsed = refs.map((r) => {
    const [net, addr] = r.split(":");
    return { network: networkOr404(net ?? ""), address: addressOr400(addr ?? "") };
  });
  for (const p of parsed) requireFeature(ws, "comparison", p.network);
  const missing: string[] = [];
  const profiles: DnaProfile[] = [];
  for (const p of parsed) {
    const s = await loadProfile(p.network.chainId, p.address);
    if (s) profiles.push(s.profile);
    else missing.push(`${p.network.slug}:${p.address}`);
  }
  if (missing.length) throw new HttpError(404, "NO_PROFILE", `Not analysed yet: ${missing.join(", ")}`, { missing });
  const cmp = compareProfiles(profiles);
  return ok({ ...cmp, classifications: profiles.map((p) => p.classifications.map((c) => ({ key: c.key, label: c.label, confidence: c.confidence }))), behavior: profiles.map((p) => p.behavior.map((b) => ({ key: b.key, title: b.title, verdict: b.verdict, confidence: b.confidence }))) });
});
