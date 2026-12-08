import { createAnonymousWorkspace, revokeCredential } from "@radar/dna/server";
import { HttpError, ok, route } from "@/lib/server/api";
import { setWorkspaceCookie } from "@/lib/server/workspace";

/** Sign out on this device: revoke the current credential and start a fresh anonymous workspace. */
export const POST = route({ rpm: 20 }, async ({ ws }) => {
  // An anonymous workspace has no other way back in: refuse instead of silently orphaning it.
  if (!ws.account) throw new HttpError(409, "NOT_SIGNED_IN", "This workspace is not signed in; signing out would lose it.");
  await revokeCredential(ws.credential);
  const fresh = await createAnonymousWorkspace();
  await setWorkspaceCookie(fresh.token);
  return ok({ signedOut: true });
});
