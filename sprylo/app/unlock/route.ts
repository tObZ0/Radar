import { route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { passwordOk, PREVIEW_COOKIE } from "@/lib/preview";

export const POST = route(async (req) => {
  await limit(req, "unlock");
  const password = String((await req.formData()).get("password") ?? "").trim();
  const headers = new Headers({ Location: "/?wrong" });
  if (passwordOk(password)) {
    headers.set("Location", "/");
    const secure = req.headers.get("x-forwarded-proto") === "https" ? "; Secure" : "";
    headers.set("Set-Cookie", `${PREVIEW_COOKIE}=${encodeURIComponent(password)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax${secure}`);
  }
  return new Response(null, { status: 303, headers });
});
