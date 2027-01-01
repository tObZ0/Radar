import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { privateKeyToAccount } from "viem/accounts";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createLocalXLayer } from "./local-evm";

const script = fileURLToPath(new URL("../scripts/deploy-verifier.mjs", import.meta.url));
const key = `0x${"22".repeat(32)}` as const;
let evm: Awaited<ReturnType<typeof createLocalXLayer>>;
const server = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const { id, method, params } = JSON.parse(body);
  const answer = await evm.rpc(method, params).then((result) => ({ result }), (error) => ({ error }));
  res.setHeader("content-type", "application/json").end(JSON.stringify({ jsonrpc: "2.0", id, ...answer }));
});
beforeAll(async () => {
  evm = await createLocalXLayer();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
});
afterAll(() => void server.close());
const run = (env: Record<string, string>) =>
  promisify(execFile)("node", [script], { env: { ...process.env, DEPLOY_RPC_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, ...env } });

it("refuses to run without a key or without funds", async () => {
  await expect(run({ DEPLOYER_PRIVATE_KEY: "" })).rejects.toThrow(/Set DEPLOYER_PRIVATE_KEY/);
  await expect(run({ DEPLOYER_PRIVATE_KEY: key })).rejects.toThrow(/no test OKB/);
});
it("deploys, checks the contract and never prints the key", async () => {
  await evm.fund(privateKeyToAccount(key).address);
  const { stdout, stderr } = await run({ DEPLOYER_PRIVATE_KEY: key });
  expect(stdout).toMatch(/NEXT_PUBLIC_QRYPT_VERIFIER_ADDRESS=0x[0-9a-fA-F]{40}/);
  expect(stdout + stderr).not.toContain(key.slice(2));
});
