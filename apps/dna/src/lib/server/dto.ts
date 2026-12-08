import "server-only";
import type { DnaProfile } from "@radar/dna";
import type { WorkspaceCtx } from "./workspace";
import { can } from "@radar/dna/server";

/** Profile as sent to the profile page: trades are paged separately; gated sections are withheld, not faked. */
export function profileDto(p: DnaProfile, ws: WorkspaceCtx, updatedAt: Date) {
  const { trades, ...rest } = p;
  const graph = can(ws.workspace.plan, "relationshipGraph", p.network);
  const advanced = can(ws.workspace.plan, "advancedBehavior", p.network);
  return {
    ...rest,
    tradeCount: trades.length,
    recentTrades: [...trades].sort((a, b) => b.timestamp - a.timestamp).slice(0, 25),
    behavior: advanced ? p.behavior : p.behavior.filter((b) => ["holding", "activityChange", "risk"].includes(b.key)),
    relationships: graph ? p.relationships : { nodes: [], edges: [], funder: p.relationships.funder, notes: [] },
    gated: { relationshipGraph: !graph, advancedBehavior: !advanced },
    updatedAt: updatedAt.toISOString(),
  };
}
export type ProfileDto = ReturnType<typeof profileDto>;
