import { NextResponse } from "next/server";
import { chainOnline } from "@/lib/server/chain";
import { route } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const GET = route(async () => NextResponse.json({ chain: await chainOnline() }));
