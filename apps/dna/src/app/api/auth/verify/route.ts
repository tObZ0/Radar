import { NextResponse } from "next/server";
import { z } from "zod";
import { AccountError } from "@radar/dna/server";
import { ok, parseBody, parseQuery, route } from "@/lib/server/api";
import { completeSignIn, requireAuthEnabled } from "@/lib/server/auth";

const Token = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "malformed token");

/**
 * Confirm a sign-in link (used by the /auth/verify page). merge=true moves this
 * browser's anonymous watches and searches into the account's workspace;
 * merge=false discards them.
 */
export const POST = route({ rpm: 30 }, async ({ req, ws }) => {
  requireAuthEnabled();
  const b = await parseBody(req, z.object({ token: Token, merge: z.boolean().default(true) }));
  const r = await completeSignIn(ws, b.token, b.merge);
  return ok({ email: r.email, outcome: r.outcome, merged: r.merged, discarded: r.discarded });
});

/** Direct link variant: consumes the token, merges automatically and redirects to Settings. */
export const GET = route({ rpm: 30 }, async ({ req, ws }) => {
  requireAuthEnabled();
  const { token } = parseQuery(req, z.object({ token: Token }));
  const to = new URL("/settings", req.nextUrl.origin);
  try {
    const r = await completeSignIn(ws, token, true);
    to.searchParams.set("auth", r.outcome);
  } catch (e) {
    if (!(e instanceof AccountError)) throw e;
    to.searchParams.set("auth", e.code);
  }
  to.hash = "account";
  return NextResponse.redirect(to, 303);
});
