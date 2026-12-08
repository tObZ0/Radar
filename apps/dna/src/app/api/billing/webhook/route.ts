import type { NextRequest } from "next/server";
import { BillingError, billingProvider } from "@radar/dna/server";
import { fail, ok } from "@/lib/server/api";
import { log } from "@/lib/server/log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe webhook endpoint. Deliberately not wrapped in route(): Stripe calls it
 * server-to-server, so there is no same-origin check and no workspace cookie.
 * Authenticity comes only from the Stripe-Signature header, verified over the
 * raw request body.
 */
export async function POST(req: NextRequest) {
  const provider = billingProvider();
  if (!provider) return fail(404, "BILLING_NOT_CONFIGURED", "Billing is not configured on this instance.");
  const raw = await req.text();
  if (raw.length > 1_000_000) return fail(413, "PAYLOAD_TOO_LARGE", "Payload too large");
  try {
    const result = await provider.handleWebhook(raw, req.headers.get("stripe-signature"));
    log.info({ path: "/api/billing/webhook", ...result }, "billing webhook");
    return ok(result);
  } catch (e) {
    if (e instanceof BillingError && e.status < 500) {
      log.warn({ path: "/api/billing/webhook", code: e.code, msg: e.message }, "billing webhook rejected");
      return fail(400, `BILLING_${e.code}`, e.message);
    }
    // Any other failure: answer 500 so Stripe retries; nothing was recorded for this event.
    log.error({ path: "/api/billing/webhook", err: (e as Error).message }, "billing webhook failed");
    return fail(500, "INTERNAL", "Webhook processing failed");
  }
}
