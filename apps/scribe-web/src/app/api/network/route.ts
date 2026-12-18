import { route } from "@/lib/server/http";
import { networkNow } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async () => networkNow());
