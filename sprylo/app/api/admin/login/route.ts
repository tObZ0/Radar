import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_COOKIE, adminEnabled, adminPasswordOk } from "@/lib/server/admin";
import { ApiError, readBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";

export const POST = route(async (req) => {
  if (!adminEnabled()) throw new ApiError(404, "Not found.");
  await limit(req, "unlock");
  const { password } = await readBody(req, z.object({ password: z.string().max(200) }));
  if (!adminPasswordOk(password.trim())) throw new ApiError(401, "That password is not right.");
  (await cookies()).set(ADMIN_COOKIE, password.trim(), {
    httpOnly: true, sameSite: "strict", secure: (await headers()).get("x-forwarded-proto") === "https", path: "/", maxAge: 60 * 60 * 24 * 7,
  });
  return NextResponse.json({ ok: true });
});

export const DELETE = route(async () => {
  (await cookies()).delete(ADMIN_COOKIE);
  return NextResponse.json({ ok: true });
});
