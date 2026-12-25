import { NextResponse } from "next/server";
import { parseTokenQuery } from "@/lib/query";
import { route } from "@/lib/server/http";
import { listTokens } from "@/lib/server/repo";

export const GET = route(async (req) => {
  const query = parseTokenQuery(Object.fromEntries(req.nextUrl.searchParams));
  return NextResponse.json(await listTokens(query));
});
