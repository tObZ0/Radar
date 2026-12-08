import type { DnaConfig } from "./config";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Optional HTML part; alert and verification emails are plain text. */
  html?: string;
}

/**
 * Outgoing email. `delivers` is true only for a sender that actually hands the
 * message to a mail provider; callers must never report a message as sent
 * otherwise.
 */
export interface EmailSender {
  readonly kind: "resend" | "log";
  readonly delivers: boolean;
  send(msg: EmailMessage): Promise<void>;
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super("Email delivery is not configured on this server (RESEND_API_KEY and DNA_EMAIL_FROM)");
  }
}

export class EmailDeliveryError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

/** Resend HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendEmailSender implements EmailSender {
  readonly kind = "resend" as const;
  readonly delivers = true;
  constructor(private opts: { apiKey: string; from: string; endpoint?: string; fetch?: typeof fetch; timeoutMs?: number }) {}

  async send(msg: EmailMessage): Promise<void> {
    const f = this.opts.fetch ?? fetch;
    let res: Response;
    try {
      res = await f(this.opts.endpoint ?? "https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${this.opts.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from: this.opts.from, to: [msg.to], subject: msg.subject, text: msg.text, ...(msg.html ? { html: msg.html } : {}) }),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
      });
    } catch (e) {
      throw new EmailDeliveryError(`Email provider unreachable: ${(e as Error).message}`);
    }
    if (!res.ok) {
      // The provider's error body may echo request details; keep only a short excerpt.
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      throw new EmailDeliveryError(`Email provider rejected the message (${res.status}) ${detail}`.trim(), res.status);
    }
  }
}

/** Development sender: writes the message (including any sign-in link) to the server log. Nothing is emailed. */
export class LogEmailSender implements EmailSender {
  readonly kind = "log" as const;
  readonly delivers = false;
  constructor(private logger: (obj: Record<string, unknown>, msg: string) => void = (o, m) => console.info(m, o)) {}

  async send(msg: EmailMessage): Promise<void> {
    this.logger({ to: msg.to, subject: msg.subject, text: msg.text }, "email NOT sent (no RESEND_API_KEY): message written to the server log");
  }
}

export function emailSender(cfg: DnaConfig, logger?: (obj: Record<string, unknown>, msg: string) => void): EmailSender {
  if (cfg.RESEND_API_KEY && cfg.DNA_EMAIL_FROM) return new ResendEmailSender({ apiKey: cfg.RESEND_API_KEY, from: cfg.DNA_EMAIL_FROM });
  return new LogEmailSender(logger);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function loginEmail(to: string, link: string, ttlMin: number): EmailMessage {
  const text = [
    "Sign in to Wallet DNA",
    "",
    `Open this link to sign in. It works once and expires in ${ttlMin} minutes:`,
    link,
    "",
    "If you did not request this, ignore this email. Wallet DNA never asks for wallet signatures, private keys or seed phrases.",
  ].join("\n");
  const html = `<div style="font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#d7dae0;background:#0c0d11;padding:24px">
<p style="margin:0 0 12px;font-weight:600">Sign in to Wallet DNA</p>
<p style="margin:0 0 16px">Open this link to sign in. It works once and expires in ${ttlMin} minutes.</p>
<p style="margin:0 0 16px"><a href="${esc(link)}" style="color:#4c8dff">Sign in</a></p>
<p style="margin:0;color:#8a8f9c">If you did not request this, ignore this email. Wallet DNA never asks for wallet signatures, private keys or seed phrases.</p>
</div>`;
  return { to, subject: "Your Wallet DNA sign-in link", text, html };
}
