import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createPublicClient, getAddress, http, type Address, type Hex } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import { getConfig, isDemo, serverRpcUrl } from "./config";
import { getDb, kvOnce } from "./db";
import { UserError } from "./http";

export interface Session { address: Address; type: "wallet" | "demo" }
const COOKIE = "lp_session", NONCE = "lp_nonce", DAYS = 7;
let secret: string | undefined;
async function key() { return (secret ??= process.env.SESSION_SECRET || (await kvOnce(await getDb(), "session_secret", () => randomBytes(32).toString("hex")))); }
const mac = async (v: string) => createHmac("sha256", await key()).update(v).digest("base64url");
async function seal(data: object, seconds: number) { const v = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + seconds * 1000 })).toString("base64url"); return `${v}.${await mac(v)}`; }
async function unseal<T>(raw: string | undefined): Promise<T | null> {
  const [v, sig] = (raw ?? "").split(".");
  if (!v || !sig) return null;
  const want = Buffer.from(await mac(v)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const d = JSON.parse(Buffer.from(v, "base64url").toString()) as T & { exp: number };
  return d.exp > Date.now() ? d : null;
}
const opts = (maxAge: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1", path: "/", maxAge });

export async function getSession(): Promise<Session | null> {
  const s = await unseal<Session>((await cookies()).get(COOKIE)?.value);
  return s && (s.type === "wallet" || isDemo()) ? { address: getAddress(s.address), type: s.type } : null;
}
export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new UserError("Sign in with your wallet first.", 401);
  return s;
}
export const loginMessage = (host: string, address: string, nonce: string) =>
  `${host} asks you to sign in with your wallet.\n\nAccount: ${address}\nNonce: ${nonce}\n\nThis proves you control the account. It is not a transaction and costs nothing.`;

export async function startLogin(host: string, address: Address) {
  const nonce = randomBytes(16).toString("hex");
  (await cookies()).set(NONCE, await seal({ nonce, address, host }, 300), opts(300));
  return loginMessage(host, address, nonce);
}
export async function finishLogin(host: string, address: Address, signature: Hex) {
  const jar = await cookies();
  const n = await unseal<{ nonce: string; address: string; host: string }>(jar.get(NONCE)?.value);
  jar.delete(NONCE);
  if (!n || n.address !== address || n.host !== host) throw new UserError("This sign-in request expired. Try again.", 401);
  // Contract wallets (EIP-1271) are checked on-chain; ordinary accounts need no RPC call.
  const { verifyMessage } = await import("viem");
  const message = loginMessage(host, address, n.nonce);
  let ok = await verifyMessage({ address, message, signature }).catch(() => false);
  if (!ok && getConfig().rpcUrl) ok = await createPublicClient({ transport: http(serverRpcUrl(), { timeout: 5000, retryCount: 0 }) }).verifyMessage({ address, message, signature }).catch(() => false);
  if (!ok) throw new UserError("That signature does not match this account.", 401);
  return setSession({ address, type: "wallet" });
}
export async function startDemoWallet() {
  if (!isDemo()) throw new UserError("Demo wallets are only available in demo mode.", 403);
  return setSession({ address: privateKeyToAddress(`0x${randomBytes(32).toString("hex")}`), type: "demo" });
}
async function setSession(s: Session) { (await cookies()).set(COOKIE, await seal(s, DAYS * 86400), opts(DAYS * 86400)); return { address: getAddress(s.address), type: s.type }; }
export async function endSession() { (await cookies()).delete(COOKIE); }
