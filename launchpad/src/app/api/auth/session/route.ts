import { z } from "zod";
import { getAddress } from "viem";
import { endSession, finishLogin, getSession, startDemoWallet, startLogin } from "@/server/auth";
import { body, clientIp, rateLimit, route, zAddress } from "@/server/http";

const Input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("challenge"), address: zAddress }),
  z.object({ action: z.literal("verify"), address: zAddress, signature: z.string().regex(/^0x[0-9a-fA-F]+$/).max(8192) }),
  z.object({ action: z.literal("demo") }),
]);
export const GET = route(async () => ({ session: await getSession() }));
export const POST = route(async (req) => {
  await rateLimit(`auth:${clientIp(req)}`, 60, 600);
  const x = await body(req, Input);
  const host = req.headers.get("host") ?? "localhost";
  if (x.action === "demo") return { session: await startDemoWallet() };
  if (x.action === "challenge") return { message: await startLogin(host, getAddress(x.address)) };
  return { session: await finishLogin(host, getAddress(x.address), x.signature as `0x${string}`) };
});
export const DELETE = route(async () => { await endSession(); return { session: null }; });
