import { z } from "zod";
import { dnaConfig, EmailSchema, issueLoginToken, loginEmail } from "@radar/dna/server";
import { appOrigin, clientIp, fail, ok, parseBody, route } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/ratelimit";
import { getEmailSender, requireAuthEnabled } from "@/lib/server/auth";

const Body = z.object({ email: EmailSchema });

/**
 * Request a sign-in link. The response is the same whether or not the address
 * already has an account, and it states plainly whether an email was actually
 * sent (delivery "email") or only written to the server log (delivery "log").
 */
export const POST = route({ rpm: 20 }, async ({ req, ws }) => {
  requireAuthEnabled();
  const cfg = dnaConfig();
  const { email } = await parseBody(req, Body);
  // In production a log-only sender would put working sign-in links into server logs: refuse instead.
  if (!getEmailSender().delivers && process.env.NODE_ENV === "production") return fail(503, "EMAIL_NOT_CONFIGURED", "Email sign-in is unavailable: email delivery is not configured on this instance.");
  const windowMs = cfg.DNA_AUTH_TOKEN_TTL_MIN * 60_000;
  const rl = await rateLimit(`dna:auth-request:${clientIp(req)}`, cfg.DNA_AUTH_MAX_PER_IP, windowMs);
  if (!rl.allowed) return fail(429, "RATE_LIMITED", `Too many sign-in requests from this network. Retry in ${Math.ceil(rl.resetMs / 60_000)} min.`);
  const issued = await issueLoginToken({ email, requestedWorkspaceId: ws.workspace.id });
  const sender = getEmailSender();
  // Emailed links always use the configured origin (never the request Host header); the log sender may fall back to it.
  const origin = appOrigin() ?? req.nextUrl.origin;
  const link = `${origin}/auth/verify?token=${issued.token}`;
  await sender.send(loginEmail(issued.email, link, cfg.DNA_AUTH_TOKEN_TTL_MIN));
  return ok({
    email: issued.email,
    delivery: sender.delivers ? "email" : "log",
    sent: sender.delivers,
    expiresAt: issued.expiresAt,
    message: sender.delivers
      ? `A sign-in link was sent to ${issued.email}. It works once and expires in ${cfg.DNA_AUTH_TOKEN_TTL_MIN} minutes.`
      : "Email delivery is not configured on this instance, so no email was sent. The sign-in link was written to the server log.",
    // Test-only escape hatch; dnaConfig() refuses DNA_EMAIL_DEV_EXPOSE when NODE_ENV=production.
    ...(cfg.DNA_EMAIL_DEV_EXPOSE ? { devLink: link } : {}),
  });
});
