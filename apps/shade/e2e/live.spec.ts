import { test, expect } from "./fixtures";
import { createPublicClient, http } from "viem";

/** Opt-in: checks the real Elysium mainnet deployment the production build defaults to. */
test.skip(process.env.LIVE_RPC !== "1", "set LIVE_RPC=1 to hit Elysium mainnet");

test("Elysium mainnet: canonical announcer and registry hold code", async () => {
  const client = createPublicClient({ transport: http("https://rpc.elysium.kinetiq.xyz") });
  expect(await client.getChainId()).toBe(99901);
  for (const address of ["0x55649E01B5Df198D18D95b5cc5051630cfD45564", "0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538"] as const) {
    expect((await client.getCode({ address }))?.length).toBeGreaterThan(2);
  }
});
