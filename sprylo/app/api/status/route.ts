import { NextResponse } from "next/server";
import { chainOnline } from "@/lib/server/chain";
import { db } from "@/lib/server/db";
import { route } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const GET = route(async () => NextResponse.json({
  chain: await chainOnline(),
  db: Boolean((await (await db()).query("SELECT 1 AS ok")).length),
}));
