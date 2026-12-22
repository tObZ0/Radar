import { NextResponse, type NextRequest } from "next/server";

/** With BEAST_SITE=1 the deployment is only the beast: it lives at "/" and RADAR's pages and APIs do not exist. */
export function middleware(req: NextRequest) {
  if (process.env.BEAST_SITE !== "1") return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname === "/") return NextResponse.rewrite(new URL("/beast", req.url));
  if (pathname === "/beast") return NextResponse.redirect(new URL("/", req.url), 308);
  if (/^\/(beast|api\/beast)(\/|$)/.test(pathname)) return NextResponse.next();
  return new NextResponse("Not found", { status: 404 });
}

export const config = { matcher: ["/((?!_next/|brand/).*)"] };
