import "server-only";
import { cookies } from "next/headers";
import { prisma, type DnaAccount, type DnaWorkspace } from "@radar/db";
import { createAnonymousWorkspace, effectivePlan, limitsFor, resolveCredential, type PlanLimits } from "@radar/dna/server";

export const WORKSPACE_COOKIE = "dna_ws";

export interface WorkspaceCtx {
  workspace: DnaWorkspace;
  account: Pick<DnaAccount, "email" | "verifiedAt"> | null;
  limits: PlanLimits;
  /** The raw cookie value this request was authenticated with (needed to revoke it on sign-in or sign-out). */
  credential: string | null;
}

/** httpOnly, SameSite=Lax, Secure in production. The value is a 32-byte random secret; the server stores only its SHA-256. */
export async function setWorkspaceCookie(token: string) {
  const jar = await cookies();
  jar.set(WORKSPACE_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 86400 });
}

/**
 * Workspace bound to an opaque httpOnly cookie: either the anonymous
 * workspace's own credential or a device session created by email sign-in.
 * Wallet DNA never asks for wallet signatures, private keys or seed phrases:
 * it only reads public chain data.
 */
export async function getWorkspace(create = true): Promise<WorkspaceCtx | null> {
  const jar = await cookies();
  const token = jar.get(WORKSPACE_COOKIE)?.value ?? null;
  const found = await resolveCredential(token);
  let ws = found?.workspace ?? null;
  let credential = found ? token : null;
  if (!ws) {
    if (!create) return null;
    const fresh = await createAnonymousWorkspace();
    ws = fresh.workspace;
    credential = fresh.token;
    await setWorkspaceCookie(fresh.token);
  } else if (Date.now() - ws.lastSeenAt.getTime() > 3_600_000) {
    await prisma.dnaWorkspace.update({ where: { id: ws.id }, data: { lastSeenAt: new Date() } });
  }
  const { account, ...workspace } = ws;
  const plan = await effectivePlan(ws.id);
  return { workspace: { ...workspace, plan }, account: account ? { email: account.email, verifiedAt: account.verifiedAt } : null, limits: limitsFor(plan), credential };
}
