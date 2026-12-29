import { NextResponse, type NextRequest } from "next/server";
import { comingSoon, passwordOk, PREVIEW_COOKIE, previewLocked } from "@/lib/preview";

export function proxy(req: NextRequest) {
  if (!previewLocked() || passwordOk(req.cookies.get(PREVIEW_COOKIE)?.value)) return NextResponse.next();
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Sprylo has not launched yet." }, { status: 401, headers });
  return new NextResponse(comingSoon(req.nextUrl.searchParams.has("wrong")), { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}

// Everything except what the "Coming soon" page and the deploy check need.
export const config = { matcher: ["/((?!_next/static/|fonts/|logo\\.svg$|og\\.png$|icon\\.svg$|apple-icon\\.png$|unlock$|api/status$).*)"] };
