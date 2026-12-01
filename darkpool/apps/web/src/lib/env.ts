export const env = {
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8787",
  defaultChainId: Number(process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID ?? 99901),
  enableLocal: process.env.NEXT_PUBLIC_ENABLE_LOCAL === "1",
  wcProjectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "",
};
