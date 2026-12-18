import "server-only";
import { XClient, xCredentialsFromEnv } from "@scribe/core";
import { getSetting, setSetting } from "@scribe/db";
import { prisma } from "./db";

export type XVerification = { ok: boolean; username?: string; error?: string; at: string };

export function xClient(): XClient | null {
  const c = xCredentialsFromEnv(process.env);
  return c ? new XClient(c) : null;
}

/** Calls GET /2/users/me with the configured credentials and records the outcome. */
export async function verifyX(by: string): Promise<XVerification> {
  const x = xClient();
  const out: XVerification = x
    ? await x.me().then((m) => ({ ok: true, username: m.username, at: new Date().toISOString() }), (e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : String(e), at: new Date().toISOString() }))
    : { ok: false, error: "X credentials are not set (X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET)", at: new Date().toISOString() };
  await setSetting(prisma, "x.verification", out, by);
  return out;
}

export const lastXVerification = () => getSetting<XVerification | null>(prisma, "x.verification", null);
