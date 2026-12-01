import { createPublicClient, http, type PublicClient } from "viem";
import { chain, config } from "./config";

export const publicClient = createPublicClient({ chain, transport: http(config.rpcUrl, { batch: true }) }) as PublicClient;
