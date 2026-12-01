import { test as base, expect, type Page } from "@playwright/test";
import { createWalletClient, http, isHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { LOCAL_RPC } from "./env";

/**
 * Injects an EIP-1193 provider announced over EIP-6963 ("SHADE Test Wallet"). Signing happens in
 * the test process with a throwaway key; all other JSON-RPC calls go to the local chain.
 */
export async function installTestWallet(page: Page, privateKey: Hex, { rpcUrl = LOCAL_RPC, chainId = 31337 } = {}) {
  const account = privateKeyToAccount(privateKey);
  const wallet = createWalletClient({ account, transport: http(rpcUrl) });
  let current = chainId;
  const rpc = async (method: string, params: unknown[]) => {
    const res = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const body = (await res.json()) as { result?: unknown; error?: { code: number; message: string } };
    if (body.error) throw Object.assign(new Error(body.error.message), { code: body.error.code });
    return body.result;
  };
  await page.exposeFunction("__shadeWalletRequest", async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
    try {
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return { result: [account.address] };
        case "eth_chainId":
          return { result: `0x${current.toString(16)}` };
        case "wallet_switchEthereumChain":
          current = parseInt((params[0] as { chainId: string }).chainId, 16);
          return { result: null };
        case "wallet_requestPermissions":
        case "wallet_getPermissions":
          return { result: [{ parentCapability: "eth_accounts" }] };
        case "personal_sign": {
          const data = params[0] as string;
          return { result: await account.signMessage({ message: isHex(data) ? { raw: data } : data }) };
        }
        case "eth_sendTransaction": {
          const tx = params[0] as { to: Hex; data?: Hex; value?: Hex; gas?: Hex };
          return { result: await wallet.sendTransaction({ chain: null, to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : undefined, gas: tx.gas ? BigInt(tx.gas) : undefined }) };
        }
        default:
          return { result: await rpc(method, params) };
      }
    } catch (e) {
      const err = e as { code?: number; shortMessage?: string; message: string };
      return { error: { code: err.code ?? -32603, message: err.shortMessage ?? err.message } };
    }
  });
  await page.addInitScript(() => {
    const listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
    const call = (window as unknown as { __shadeWalletRequest: (a: unknown) => Promise<{ result?: unknown; error?: { code: number; message: string } }> }).__shadeWalletRequest;
    const provider = {
      request: async (args: { method: string; params?: unknown[] }) => {
        const r = await call(args);
        if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
        if (args.method === "wallet_switchEthereumChain") (listeners.chainChanged ?? []).forEach((l) => l((args.params![0] as { chainId: string }).chainId));
        return r.result;
      },
      on: (e: string, l: (...a: unknown[]) => void) => ((listeners[e] ??= []).push(l), provider),
      removeListener: (e: string, l: (...a: unknown[]) => void) => ((listeners[e] = (listeners[e] ?? []).filter((x) => x !== l)), provider),
    };
    const info = { uuid: "5f0e0000-0000-4000-8000-5ade5ade5ade", name: "SHADE Test Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'><rect width='1' height='1' fill='%23888'/></svg>", rdns: "xyz.shade.testwallet" };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });
  return account;
}

/** Collects console errors and page errors so every test can assert a clean run. */
export const test = base.extend<{ errors: string[] }>({
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    // Report failing requests by URL; the browser's own "Failed to load resource" line has none.
    page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
    page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    await use(errors);
  },
});

export async function connectWallet(page: Page) {
  const connected = page.locator("header").getByRole("button", { name: /0x[0-9a-fA-F]{4}…/ });
  const connect = page.locator("header").getByRole("button", { name: "Connect" });
  // An already-authorised injected wallet may reconnect by itself; the Connect button is
  // disabled while wagmi reconnects. Wait for one settled state, then act.
  const state = async () => ((await connected.isVisible()) ? "connected" : (await connect.isVisible()) && (await connect.isEnabled()) ? "ready" : "pending");
  await expect
    .poll(
      async () => {
        const a = await state();
        await page.waitForTimeout(1000); // must hold for a second (reconnect starts just after hydration)
        return a === (await state()) ? a : "pending";
      },
      { timeout: 30_000 },
    )
    .not.toBe("pending");
  if (!(await connected.isVisible())) {
    await connect.click();
    await page.getByText("SHADE Test Wallet").click();
  }
  await expect(connected).toBeVisible();
}

export async function unlockIdentity(page: Page) {
  await connectWallet(page);
  await page.getByRole("button", { name: /Sign to unlock/ }).click();
}

export async function rpcBalance(address: string): Promise<bigint> {
  const res = await fetch(LOCAL_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [address, "latest"] }) });
  return BigInt(((await res.json()) as { result: string }).result);
}

export { expect };
