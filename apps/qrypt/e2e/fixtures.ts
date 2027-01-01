import { test as base, expect, type Page } from "@playwright/test";
import { createWalletClient, custom, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { xlayerTestnet } from "../src/lib/xlayer/chains";
import { createLocalXLayer } from "../test/local-evm";

type Evm = Awaited<ReturnType<typeof createLocalXLayer>>;
const TESTNET = /^https:\/\/(testrpc\.xlayer\.tech|xlayertestrpc\.okx\.com)\//;
const MAINNET = /^https:\/\/(rpc\.xlayer\.tech|xlayerrpc\.okx\.com)\//;

/**
 * Every test fails on a page error, a console error or a CSP violation. Calls to the testnet RPC
 * are answered by a local EVM (test/local-evm.ts), and mainnet is made unreachable.
 */
export const test = base.extend<{ evm: Evm; allowedConsole: RegExp[] }>({
  allowedConsole: [[/net::ERR_FAILED/], { option: true }],
  evm: async ({}, provide) => provide(await createLocalXLayer()),
  page: async ({ page, evm, allowedConsole }, provide) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !allowedConsole.some((r) => r.test(m.text()))) problems.push(`console: ${m.text()}`);
    });
    await page.route(MAINNET, (r) => r.abort());
    await page.route(TESTNET, async (route) => {
      const body = route.request().postDataJSON() as { id: number; method: string; params?: unknown[] };
      const answer = await evm.rpc(body.method, body.params).then(
        (result) => ({ result }),
        (error: unknown) => ({ error }),
      );
      await route.fulfill({ json: { jsonrpc: "2.0", id: body.id, ...answer }, headers: { "access-control-allow-origin": "*" } });
    });
    await provide(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

/** A real EIP-6963 wallet: transactions are signed here with a secp256k1 key and run by the EVM. */
export async function installWallet(page: Page, evm: Evm, opts: { chainId?: string; reject?: { value: boolean } } = {}) {
  const account = privateKeyToAccount(generatePrivateKey());
  await evm.fund(account.address);
  const wallet = createWalletClient({ account, chain: xlayerTestnet, transport: custom({ request: ({ method, params }) => evm.rpc(method, params as unknown[]) }) });
  await page.exposeFunction("__send", async (tx: { to?: Hex; data: Hex }) => {
    if (opts.reject?.value) return "rejected";
    return wallet.sendTransaction({ to: tx.to, data: tx.data, gas: 3_000_000n });
  });
  await page.exposeFunction("__rpc", (method: string, params: unknown[]) => evm.rpc(method, params));
  await page.addInitScript(
    ({ address, initial }) => {
      const w = window as unknown as { __send(tx: unknown): Promise<string>; __rpc(m: string, p: unknown[]): Promise<unknown> };
      let chainId = initial;
      let connected = false;
      const listeners: Record<string, ((v: unknown) => void)[]> = {};
      const provider = {
        async request({ method, params = [] }: { method: string; params?: unknown[] }) {
          switch (method) {
            case "eth_requestAccounts":
              connected = true;
              return [address];
            case "eth_accounts":
              return connected ? [address] : [];
            case "eth_chainId":
              return chainId;
            case "wallet_switchEthereumChain":
              chainId = (params[0] as { chainId: string }).chainId;
              (listeners.chainChanged ?? []).forEach((f) => f(chainId));
              return null;
            case "wallet_requestPermissions":
              connected = true;
              return [{ parentCapability: "eth_accounts", caveats: [{ type: "restrictReturnedAccounts", value: [address] }] }];
            case "wallet_revokePermissions":
              connected = false;
              return null;
            case "eth_sendTransaction": {
              const hash = await w.__send(params[0]);
              if (hash === "rejected") throw Object.assign(new Error("User rejected the request."), { code: 4001 });
              return hash;
            }
            default:
              return w.__rpc(method, params);
          }
        },
        on(e: string, f: (v: unknown) => void) {
          (listeners[e] ??= []).push(f);
        },
        removeListener(e: string, f: (v: unknown) => void) {
          listeners[e] = (listeners[e] ?? []).filter((x) => x !== f);
        },
      };
      const info = { uuid: "0f0e0d0c-0b0a-4908-8706-050403020100", name: "Test Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "test.wallet" };
      const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { address: account.address, initial: opts.chainId ?? "0x7a0" },
  );
  return account;
}

/** Makes a key and a signature through the UI and leaves the page on the signing tool. */
export async function signInLab(page: Page, algorithm = "ML-DSA-65", message = "Transfer 10 OKB to Alice") {
  await page.goto("/lab/keys");
  await page.getByRole("radio", { name: new RegExp(`^${algorithm}`) }).check();
  await page.getByRole("button", { name: "Generate key pair" }).click();
  await page.getByRole("link", { name: "Sign a message" }).click();
  await page.getByRole("radio", { name: new RegExp(`^${algorithm}`) }).check();
  await page.getByLabel("Message", { exact: true }).fill(message);
  await page.getByRole("button", { name: "Sign message" }).click();
  await expect(page.getByText(/^Signed in /)).toBeVisible();
}
