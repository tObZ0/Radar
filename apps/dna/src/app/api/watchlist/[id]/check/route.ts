import { prisma } from "@radar/db";
import { checkWatch } from "@radar/dna/server";
import { HttpError, ok, route } from "@/lib/server/api";

/** Run a watch check now (re-analyses the wallet and diffs against the last snapshot). */
export const POST = route<{ id: string }>({ rpm: 10 }, async ({ params, ws }) => {
  const w = await prisma.dnaWatch.findFirst({ where: { id: params.id, workspaceId: ws.workspace.id } });
  if (!w) throw new HttpError(404, "NOT_FOUND", "Watched wallet not found");
  if (w.lastCheckedAt && Date.now() - w.lastCheckedAt.getTime() < 60_000) throw new HttpError(429, "TOO_SOON", "This wallet was checked less than a minute ago.");
  return ok(await checkWatch(w.id));
});

/** Analyses started here run after the response (see setInlineRunner); allow them to finish on serverless hosts. */
export const maxDuration = 300;
