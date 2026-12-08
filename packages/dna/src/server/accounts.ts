import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma, type DnaAccount, type DnaWorkspace, type Prisma } from "@radar/db";
import { dnaConfig } from "./config";
import { effectivePlan, limitsFor } from "./plans";

/**
 * Optional email accounts for workspaces (passwordless magic links).
 *
 * Every secret that reaches a browser (workspace cookie, device session
 * cookie, sign-in token) is 32 random bytes; only its SHA-256 is stored and
 * looked up, so comparisons never touch the raw value. Sign-in tokens are
 * single-use (claimed with one conditional UPDATE) and expire.
 */

export const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");
export const newSecret = () => randomBytes(32).toString("base64url");
/** Shape of every secret issued here (43 base64url chars). Anything else is rejected before a lookup. */
export const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;

export const EmailSchema = z.string().trim().toLowerCase().min(3).max(254).email();
export const normalizeEmail = (email: string) => EmailSchema.parse(email);

export class AccountError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type WorkspaceWithAccount = DnaWorkspace & { account: DnaAccount | null };
export interface ResolvedCredential {
  workspace: WorkspaceWithAccount;
  credential: { kind: "workspace" | "session"; id: string };
}

/** A new anonymous workspace and the cookie value that opens it. */
export async function createAnonymousWorkspace(): Promise<{ workspace: WorkspaceWithAccount; token: string }> {
  const token = newSecret();
  const workspace = await prisma.dnaWorkspace.create({ data: { tokenHash: sha256Hex(token), plan: dnaConfig().DNA_DEFAULT_PLAN }, include: { account: true } });
  return { workspace, token };
}

/** Find the workspace a cookie value opens: its own anonymous credential, or a device session. */
export async function resolveCredential(token: string | undefined | null): Promise<ResolvedCredential | null> {
  if (!token || !SECRET_RE.test(token)) return null;
  const hash = sha256Hex(token);
  const ws = await prisma.dnaWorkspace.findUnique({ where: { tokenHash: hash }, include: { account: true } });
  if (ws) return { workspace: ws, credential: { kind: "workspace", id: ws.id } };
  const s = await prisma.dnaSession.findUnique({ where: { tokenHash: hash }, include: { workspace: { include: { account: true } } } });
  if (!s) return null;
  if (Date.now() - s.lastSeenAt.getTime() > 3_600_000) await prisma.dnaSession.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  return { workspace: s.workspace, credential: { kind: "session", id: s.id } };
}

/** New device credential for a workspace. */
export async function createSession(workspaceId: string): Promise<string> {
  const token = newSecret();
  await prisma.dnaSession.create({ data: { workspaceId, tokenHash: sha256Hex(token) } });
  return token;
}

/** Make a cookie value useless: delete its session, or rotate the workspace's own credential to an unknown value. */
export async function revokeCredential(token: string | undefined | null): Promise<void> {
  if (!token || !SECRET_RE.test(token)) return;
  const hash = sha256Hex(token);
  const { count } = await prisma.dnaSession.deleteMany({ where: { tokenHash: hash } });
  if (count === 0) await prisma.dnaWorkspace.updateMany({ where: { tokenHash: hash }, data: { tokenHash: sha256Hex(newSecret()) } });
}

/** Issue a sign-in token for an email. Rate limited per address (counted in the database, so it holds across instances). */
export async function issueLoginToken(input: { email: string; requestedWorkspaceId?: string | null; now?: Date }): Promise<{ token: string; email: string; expiresAt: Date }> {
  const cfg = dnaConfig();
  const email = normalizeEmail(input.email);
  const now = input.now ?? new Date();
  const windowStart = new Date(now.getTime() - cfg.DNA_AUTH_TOKEN_TTL_MIN * 60_000);
  const recent = await prisma.dnaLoginToken.count({ where: { email, createdAt: { gt: windowStart } } });
  if (recent >= cfg.DNA_AUTH_MAX_PER_EMAIL) throw new AccountError(429, "RATE_LIMITED", `Too many sign-in links requested for this address. Try again in ${cfg.DNA_AUTH_TOKEN_TTL_MIN} minutes.`);
  // Housekeeping: drop tokens that expired more than a day ago.
  await prisma.dnaLoginToken.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 86_400_000) } } });
  const token = newSecret();
  const expiresAt = new Date(now.getTime() + cfg.DNA_AUTH_TOKEN_TTL_MIN * 60_000);
  await prisma.dnaLoginToken.create({ data: { tokenHash: sha256Hex(token), email, requestedWorkspaceId: input.requestedWorkspaceId ?? null, expiresAt, createdAt: now } });
  return { token, email, expiresAt };
}

export interface MergeResult {
  watchesMoved: number;
  watchesSkippedDuplicate: number;
  watchesSkippedLimit: number;
  searchesMoved: number;
}

export interface SignInResult {
  email: string;
  workspaceId: string;
  /** linked: this workspace now belongs to the email. switched: the email already owned another workspace. already: no change. created: a new workspace was made for the email. */
  outcome: "linked" | "switched" | "already" | "created";
  merged: MergeResult | null;
  /** The anonymous workspace that was discarded because the user chose not to merge it. */
  discarded: boolean;
}

/** Claim a sign-in token (single use) and attach its email to `currentWorkspaceId` or switch to the email's workspace. */
export async function consumeLoginToken(token: string, currentWorkspaceId: string | null, opts: { merge?: boolean; now?: Date } = {}): Promise<SignInResult> {
  if (!SECRET_RE.test(token)) throw new AccountError(400, "TOKEN_INVALID", "This sign-in link is not valid.");
  const now = opts.now ?? new Date();
  const hash = sha256Hex(token);
  const claimed = await prisma.dnaLoginToken.updateMany({ where: { tokenHash: hash, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
  const row = await prisma.dnaLoginToken.findUnique({ where: { tokenHash: hash } });
  if (claimed.count !== 1 || !row) {
    if (!row) throw new AccountError(400, "TOKEN_INVALID", "This sign-in link is not valid.");
    if (row.usedAt) throw new AccountError(410, "TOKEN_USED", "This sign-in link has already been used. Request a new one.");
    throw new AccountError(410, "TOKEN_EXPIRED", "This sign-in link has expired. Request a new one.");
  }
  return attachEmail(row.email, currentWorkspaceId, opts.merge ?? true, now, 0);
}

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "P2002";

async function attachEmail(email: string, currentWorkspaceId: string | null, merge: boolean, now: Date, attempt: number): Promise<SignInResult> {
  const current = currentWorkspaceId ? await prisma.dnaWorkspace.findUnique({ where: { id: currentWorkspaceId }, include: { account: true } }) : null;
  const existing = await prisma.dnaAccount.findUnique({ where: { email } });
  if (existing) {
    await prisma.dnaAccount.update({ where: { id: existing.id }, data: { verifiedAt: existing.verifiedAt ?? now, lastLoginAt: now } });
    if (current && existing.workspaceId === current.id) return { email, workspaceId: current.id, outcome: "already", merged: null, discarded: false };
    let merged: MergeResult | null = null;
    let discarded = false;
    // Only an anonymous workspace is merged or discarded; a workspace owned by another email is left untouched.
    if (current && !current.account) {
      if (merge) merged = await mergeWorkspaces(current.id, existing.workspaceId);
      else {
        await prisma.dnaWorkspace.delete({ where: { id: current.id } });
        discarded = true;
      }
    }
    return { email, workspaceId: existing.workspaceId, outcome: "switched", merged, discarded };
  }
  try {
    if (current && !current.account) {
      await prisma.dnaAccount.create({ data: { email, workspaceId: current.id, verifiedAt: now, lastLoginAt: now } });
      return { email, workspaceId: current.id, outcome: "linked", merged: null, discarded: false };
    }
    const ws = await prisma.dnaWorkspace.create({
      data: { tokenHash: sha256Hex(newSecret()), plan: dnaConfig().DNA_DEFAULT_PLAN, account: { create: { email, verifiedAt: now, lastLoginAt: now } } },
    });
    return { email, workspaceId: ws.id, outcome: "created", merged: null, discarded: false };
  } catch (e) {
    // A concurrent sign-in created the account (or linked this workspace) first: re-evaluate once.
    if (isUniqueViolation(e) && attempt === 0) return attachEmail(email, currentWorkspaceId, merge, now, 1);
    throw e;
  }
}

/**
 * Move an anonymous workspace's watches (with their alerts), searches and
 * missing settings into `targetId`, then delete it. Watches already present in
 * the target (same network and address) are skipped, as are watches beyond the
 * target plan's watchlist limit.
 */
export async function mergeWorkspaces(sourceId: string, targetId: string): Promise<MergeResult> {
  if (sourceId === targetId) throw new Error("cannot merge a workspace into itself");
  const cap = limitsFor(await effectivePlan(targetId)).watchlist;
  return prisma.$transaction(async (tx) => {
    const source = await tx.dnaWorkspace.findUniqueOrThrow({ where: { id: sourceId }, include: { account: true, watches: { orderBy: { createdAt: "asc" } } } });
    if (source.account) throw new Error("refusing to merge a workspace that belongs to an account");
    const target = await tx.dnaWorkspace.findUniqueOrThrow({ where: { id: targetId }, include: { watches: { select: { chainId: true, address: true } } } });
    const have = new Set(target.watches.map((w) => `${w.chainId}:${w.address}`));
    let room = cap - target.watches.length;
    const moved: string[] = [];
    let dup = 0;
    let overLimit = 0;
    for (const w of source.watches) {
      const k = `${w.chainId}:${w.address}`;
      if (have.has(k)) dup++;
      else if (room <= 0) overLimit++;
      else {
        moved.push(w.id);
        have.add(k);
        room--;
      }
    }
    if (moved.length) {
      await tx.dnaWatch.updateMany({ where: { id: { in: moved } }, data: { workspaceId: targetId } });
      await tx.dnaAlert.updateMany({ where: { watchId: { in: moved } }, data: { workspaceId: targetId } });
    }
    const searches = await tx.dnaSearch.updateMany({ where: { workspaceId: sourceId }, data: { workspaceId: targetId } });
    const settings = { ...(source.settings as Record<string, unknown>), ...(target.settings as Record<string, unknown>) };
    await tx.dnaWorkspace.update({ where: { id: targetId }, data: { settings: settings as Prisma.InputJsonValue } });
    // Cascades whatever was not moved (duplicate watches and their alerts, usage counters, sessions).
    await tx.dnaWorkspace.delete({ where: { id: sourceId } });
    return { watchesMoved: moved.length, watchesSkippedDuplicate: dup, watchesSkippedLimit: overLimit, searchesMoved: searches.count };
  });
}
