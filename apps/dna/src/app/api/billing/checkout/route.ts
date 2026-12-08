import { billingProvider } from "@radar/dna/server";
import { HttpError, ok, route } from "@/lib/server/api";

/** Create a Stripe Checkout Session for Pro and return its hosted URL. */
export const POST = route({ rpm: 10 }, async ({ ws }) => {
  const provider = billingProvider();
  if (!provider) throw new HttpError(503, "BILLING_NOT_CONFIGURED", "Billing is not configured on this instance.");
  return ok(await provider.createCheckout(ws.workspace.id, "PRO"));
});
