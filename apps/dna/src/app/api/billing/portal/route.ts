import { billingProvider } from "@radar/dna/server";
import { HttpError, ok, route } from "@/lib/server/api";

/** Create a Stripe Billing Portal session for this workspace's customer. */
export const POST = route({ rpm: 10 }, async ({ ws }) => {
  const provider = billingProvider();
  if (!provider) throw new HttpError(503, "BILLING_NOT_CONFIGURED", "Billing is not configured on this instance.");
  return ok(await provider.createPortal(ws.workspace.id));
});
