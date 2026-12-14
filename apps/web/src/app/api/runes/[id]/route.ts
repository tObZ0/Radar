import { getRune } from "@rune/intel";
import { route } from "@/lib/server/api";

export const GET = route<{ id: string }>({ maxAge: 10 }, ({ params }) => getRune(decodeURIComponent(params.id)));
