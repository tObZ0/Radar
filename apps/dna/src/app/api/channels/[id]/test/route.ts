import { sendTestMessage } from "@radar/dna/server";
import { ok, route } from "@/lib/server/api";
import { ownChannel } from "@/lib/server/channels";

/** Send a sample notification now. Unverified email channels receive a verification code instead. */
export const POST = route<{ id: string }>({ rpm: 6 }, async ({ params, ws }) => {
  const c = await ownChannel(params.id, ws.workspace.id);
  return ok(await sendTestMessage(c));
});
