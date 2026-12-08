import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma, type DnaWorkspace } from "@radar/db";
import { dnaConfig, effectivePlan, limitsFor, type PlanLimits } from "@radar/dna/server";

export const WORKSPACE_COOKIE = "dna_ws";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export interface WorkspaceCtx {
  workspace: DnaWorkspace;
  limits: PlanLimits;
}

/**
 * Anonymous workspace bound to an opaque httpOnly cookie. Only the SHA-256 of
 * the token is stored. Wallet DNA never asks for wallet signatures, private
 * keys or seed phrases: it only reads public chain data.
 */
export async function getWorkspace(create = true): Promise<WorkspaceCtx | null> {
  const jar = await cookies();
  const token = jar.get(WORKSPACE_COOKIE)?.value;
  let ws = token && /^[A-Za-z0-9_-]{43}$/.test(token) ? await prisma.dnaWorkspace.findUnique({ where: { tokenHash: sha256(token) } }) : null;
  if (!ws) {
    if (!create) return null;
    const t = randomBytes(32).toString("base64url");
    ws = await prisma.dnaWorkspace.create({ data: { tokenHash: sha256(t), plan: dnaConfig().DNA_DEFAULT_PLAN } });
    jar.set(WORKSPACE_COOKIE, t, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 86400 });
  } else if (Date.now() - ws.lastSeenAt.getTime() > 3_600_000) {
    await prisma.dnaWorkspace.update({ where: { id: ws.id }, data: { lastSeenAt: new Date() } });
  }
  const plan = await effectivePlan(ws.id);
  return { workspace: { ...ws, plan }, limits: limitsFor(plan) };
}
