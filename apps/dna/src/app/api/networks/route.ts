import { listNetworks } from "@radar/dna/server";
import { ok, route } from "@/lib/server/api";

export const GET = route({ rpm: 240 }, async () => ok(listNetworks()));
