import { DEMO_WALLETS } from "@radar/dna";
import { dnaConfig } from "@radar/dna/server";
import { ok, route } from "@/lib/server/api";

/** Synthetic demo wallets (only when demo mode is enabled). */
export const GET = route({ rpm: 120 }, async () => ok(dnaConfig().DNA_DEMO_ENABLED ? DEMO_WALLETS.map((w) => ({ address: w.address, label: w.label, persona: w.persona })) : []));
