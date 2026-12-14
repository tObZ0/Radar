import { txDetail } from "@rune/intel";
import { route } from "@/lib/server/api";

export const GET = route<{ txid: string }>({ maxAge: 30 }, ({ params }) => txDetail(params.txid.toLowerCase()));
