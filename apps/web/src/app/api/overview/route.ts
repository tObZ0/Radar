import { kickIndexer } from "@/lib/server/indexer";
import { activitySeries, largestTransfers, latestEtchings, movers, overview, trending, unusualActivity } from "@rune/intel";
import { route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route({ maxAge: 15 }, () => {
  kickIndexer();
  return cached("overview", 15_000, async () => {
    const [ov, series, trend, mv, whales, etchings, unusual] = await Promise.all([
      overview(),
      activitySeries({ bucket: "hour", points: 48 }),
      trending(10),
      movers(),
      largestTransfers({ hours: 24, limit: 8, minShare: 0.001, minHolders: 10 }),
      latestEtchings({ limit: 8 }),
      unusualActivity({ hours: 6, baselineHours: 48, minTxs: 5, limit: 8 }),
    ]);
    return { ...ov, series, trending: trend, movers: mv, whales, etchings, unusual };
  });
});
