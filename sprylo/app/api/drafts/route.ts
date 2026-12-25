import { NextResponse } from "next/server";
import { route } from "@/lib/server/http";
import { listDrafts } from "@/lib/server/repo";
import { readSession } from "@/lib/server/session";

export const GET = route(async () => {
  const session = await readSession();
  return NextResponse.json({ drafts: session ? await listDrafts(session) : [] });
});
