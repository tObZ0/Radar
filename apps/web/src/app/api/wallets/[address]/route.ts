import { walletProfile } from "@rune/intel";
import { route } from "@/lib/server/api";

export const GET = route<{ address: string }>({ maxAge: 10, rpm: 60 }, ({ params }) => walletProfile(decodeURIComponent(params.address)));
