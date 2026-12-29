import { NextResponse } from "next/server";
import { z } from "zod";
import { launchIssue } from "@/lib/policy";
import { publishMessage } from "@/lib/publish";
import { isAdmin } from "@/lib/server/admin";
import { launchWallets, requireLaunchWallet, signedBy, verificationOn, verifyToken } from "@/lib/server/chain";
import { type DraftContext, editableDraft } from "@/lib/server/draft-access";
import { ApiError, readBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { addressTaken, publishDraft } from "@/lib/server/repo";
import { addressSchema } from "@/lib/validate";

const Body = z.object({
  address: addressSchema,
  wallet: z.string().regex(/^0x[0-9a-fA-F]{40}$/, "Connect the wallet you launched with.").optional(),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/, "That signature is not valid.").max(8000).optional(),
});

/** Called twice: first without a signature to check the token, then with one to list it. */
export const POST = route<DraftContext>(async (req, ctx) => {
  const { draft, session, launch } = await editableDraft(ctx);
  const { address: raw, wallet, signature } = await readBody(req, Body);
  await limit(req, "publish");
  const issue = (await isAdmin()) ? null : launchIssue(launch);
  if (issue) throw new ApiError(422, issue);
  if (await addressTaken(raw)) throw new ApiError(409, "That contract address is already listed on Sprylo.");
  const address = await verifyToken(raw, launch.name, launch.ticker);
  if (verificationOn()) {
    const owners = await launchWallets(address);
    if (!wallet) throw new ApiError(422, "Connect the wallet you launched with, so Sprylo knows the token is yours.");
    requireLaunchWallet(wallet, owners);
    const message = publishMessage({ name: launch.name, ticker: launch.ticker, address, draftId: draft.id });
    if (!signature) return NextResponse.json({ sign: message });
    if (!(await signedBy(wallet, message, signature))) throw new ApiError(403, "That signature did not come from the connected wallet. Try again.");
  }
  const slug = await publishDraft(draft.id, session, launch, address, verificationOn() ? wallet! : null);
  if (!slug) throw new ApiError(409, "That token is already published.");
  return NextResponse.json({ slug });
});
