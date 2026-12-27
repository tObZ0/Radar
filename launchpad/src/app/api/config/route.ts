import { getConfig, isDemo, permitKeys } from "@/server/config";
import { syncChain, syncStatus } from "@/server/chain";
import { route } from "@/server/http";
import { toHex } from "viem";

export const dynamic = "force-dynamic";
export const GET = route(async () => {
  if (!isDemo()) await syncChain();
  return { ...getConfig(), publicKey: toHex((await permitKeys()).publicKey), sync: isDemo() ? null : syncStatus };
});
