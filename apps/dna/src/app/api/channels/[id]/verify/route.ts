import { z } from "zod";
import { verifyEmailChannel } from "@radar/dna/server";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";
import { ownChannel } from "@/lib/server/channels";

const Body = z.object({ code: z.string().trim().regex(/^\d{6}$/, "6-digit code") });

export const POST = route<{ id: string }>({ rpm: 10 }, async ({ req, params, ws }) => {
  const c = await ownChannel(params.id, ws.workspace.id);
  if (c.kind !== "EMAIL") throw new HttpError(400, "NOT_EMAIL", "Only email channels need verification.");
  if (c.verifiedAt) return ok({ verified: true });
  const { code } = await parseBody(req, Body);
  if (!(await verifyEmailChannel(c, code))) throw new HttpError(400, "WRONG_CODE", "That code is not correct.");
  return ok({ verified: true });
});
