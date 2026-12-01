export const env = {
  /** Empty = DARKPOOL services not configured: the app makes no API calls and shows trading as not live. */
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "",
  defaultChainId: Number(process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID ?? 99901),
  enableLocal: process.env.NEXT_PUBLIC_ENABLE_LOCAL === "1",
  wcProjectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "",
};
