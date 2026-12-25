import "server-only";
import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";

const COOKIE = "sprylo_sid";
const VALID = /^[0-9a-f-]{36}$/;

/** The anonymous browser session that owns drafts and chats. */
export async function readSession(): Promise<string | null> {
  const value = (await cookies()).get(COOKIE)?.value;
  return value && VALID.test(value) ? value : null;
}

/** Only callable from route handlers, because it may set a cookie. */
export async function ensureSession(): Promise<string> {
  const existing = await readSession();
  if (existing) return existing;
  const id = randomUUID();
  (await cookies()).set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: (await headers()).get("x-forwarded-proto") === "https",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return id;
}
