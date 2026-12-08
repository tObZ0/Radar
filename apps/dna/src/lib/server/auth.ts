import "server-only";
import { consumeLoginToken, createSession, dnaConfig, emailSender, revokeCredential, type EmailSender, type SignInResult } from "@radar/dna/server";
import { HttpError } from "./api";
import { log } from "./log";
import { setWorkspaceCookie, type WorkspaceCtx } from "./workspace";

let sender: EmailSender | undefined;
export function getEmailSender(): EmailSender {
  sender ??= emailSender(dnaConfig(), (obj, msg) => log.warn(obj, msg));
  return sender;
}

export type Delivery = "email" | "log";
export function authStatus(): { enabled: boolean; delivery: Delivery; ttlMin: number } {
  const cfg = dnaConfig();
  // Production without real email delivery cannot offer sign-in (links must never go to logs).
  const usable = getEmailSender().delivers || process.env.NODE_ENV !== "production";
  return { enabled: cfg.DNA_AUTH_ENABLED && usable, delivery: getEmailSender().delivers ? "email" : "log", ttlMin: cfg.DNA_AUTH_TOKEN_TTL_MIN };
}

export function requireAuthEnabled() {
  if (!dnaConfig().DNA_AUTH_ENABLED) throw new HttpError(503, "AUTH_DISABLED", "Email sign-in is disabled on this instance.");
}

/**
 * Consume a sign-in token for the current request's workspace, then give this
 * browser a fresh device credential for the resulting workspace and revoke the
 * one it used before (no session fixation, other devices stay signed in).
 */
export async function completeSignIn(ws: WorkspaceCtx, token: string, merge: boolean): Promise<SignInResult> {
  const result = await consumeLoginToken(token, ws.workspace.id, { merge });
  const session = await createSession(result.workspaceId);
  await revokeCredential(ws.credential);
  await setWorkspaceCookie(session);
  log.info({ outcome: result.outcome, merged: result.merged, discarded: result.discarded }, "sign-in completed");
  return result;
}
