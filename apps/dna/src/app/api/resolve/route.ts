import { z } from "zod";
import { detectNetworks, resolveInput } from "@radar/dna/server";
import { ok, parseQuery, route } from "@/lib/server/api";

/** Address validation, ENS resolution and network detection. */
export const GET = route({ rpm: 60 }, async ({ req }) => {
  const { q, detect } = parseQuery(req, z.object({ q: z.string().max(200), detect: z.enum(["0", "1"]).default("1") }));
  const r = await resolveInput(q);
  if (!r.ok) return ok({ resolved: r, networks: [] });
  return ok({ resolved: r, networks: detect === "1" ? await detectNetworks(r.address) : [] });
});
