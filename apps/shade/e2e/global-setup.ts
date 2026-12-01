import { LOCAL_ENV } from "./env";

/** Boot the local chain (unless one is already serving on :8545) and verify the expected deployments. */
export default async function globalSetup() {
  const alive = await fetch(LOCAL_ENV.NEXT_PUBLIC_LOCAL_RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) })
    .then((r) => r.ok)
    .catch(() => false);
  if (alive) return;
  // @ts-expect-error -- plain ESM helper shared with `pnpm chain:local`
  const { startLocalChain, ADDRESSES } = await import("./local-chain.mjs");
  if (ADDRESSES.announcer !== LOCAL_ENV.NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS || ADDRESSES.registry !== LOCAL_ENV.NEXT_PUBLIC_LOCAL_REGISTRY_ADDRESS) {
    throw new Error("Local deployment addresses drifted from e2e/env.ts");
  }
  const { server } = await startLocalChain();
  return async () => server.close();
}
