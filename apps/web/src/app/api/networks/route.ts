import { getChains } from "@radar/chains";
import { checkRpcHealth } from "@radar/core";
import { ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";

export const dynamic = "force-dynamic";

/** GET /api/networks[?health=1] — supported chains (public config only) and optional live RPC health. */
export const GET = route({ rpm: 60 }, async ({ req }) => {
  const chains = getChains();
  const withHealth = req.nextUrl.searchParams.get("health") === "1";
  const health = withHealth ? await cached("rpc-health", 30_000, () => Promise.all(chains.map((c) => checkRpcHealth(c)))) : null;
  return ok(
    chains.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      shortName: c.shortName,
      testnet: c.testnet,
      nativeCurrency: c.nativeCurrency,
      explorerUrl: c.explorerUrl,
      color: c.color,
      dexes: c.dexes.map((d) => ({ id: d.id, name: d.name, kind: d.kind, factory: d.factory })),
      wrappedNative: c.wrappedNative ?? null,
      features: c.features,
      notes: c.notes ?? [],
      hasWebSocket: c.wsUrls.length > 0,
      confirmations: c.confirmations,
      health: health?.find((h) => h.chainId === c.id) ?? null,
    })),
  );
});
