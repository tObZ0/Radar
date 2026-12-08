import { dnaConfig } from "./config";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Minimal outbound email abstraction (alert delivery, verification codes). */
export interface EmailSender {
  readonly name: string;
  /** false when messages are not actually delivered (dev log-only sender). */
  readonly delivers: boolean;
  send(msg: EmailMessage): Promise<{ id?: string }>;
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super("Email delivery is not configured on this server (RESEND_API_KEY and DNA_EMAIL_FROM)");
  }
}

/** Resend HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendEmailSender implements EmailSender {
  readonly name = "resend";
  readonly delivers = true;
  constructor(private apiKey: string, private from: string, private baseUrl = "https://api.resend.com") {}

  async send(msg: EmailMessage): Promise<{ id?: string }> {
    const res = await fetch(`${this.baseUrl}/emails`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: this.from, to: [msg.to], subject: msg.subject, text: msg.text }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) throw Object.assign(new Error(`Resend responded ${res.status}${body.message ? `: ${String(body.message).slice(0, 200)}` : ""}`), { status: res.status });
    return { id: body.id };
  }
}

/** Development sender: logs the message and reports that nothing was delivered. */
export class LogEmailSender implements EmailSender {
  readonly name = "log";
  readonly delivers = false;
  constructor(private log: (m: string, x?: unknown) => void = (m, x) => console.info(m, x)) {}
  async send(msg: EmailMessage): Promise<{ id?: string }> {
    this.log("[dna email, not sent: email delivery not configured]", { to: msg.to, subject: msg.subject, text: msg.text });
    return {};
  }
}

/**
 * Resend when RESEND_API_KEY and DNA_EMAIL_FROM are set; otherwise the
 * log-only sender outside production and null in production. Callers must
 * check `delivers` before reporting a message as sent.
 */
export function emailSender(): EmailSender | null {
  const cfg = dnaConfig();
  if (cfg.RESEND_API_KEY && cfg.DNA_EMAIL_FROM) return new ResendEmailSender(cfg.RESEND_API_KEY, cfg.DNA_EMAIL_FROM);
  return process.env.NODE_ENV === "production" ? null : new LogEmailSender();
}

export const emailConfigured = () => Boolean(emailSender()?.delivers);
