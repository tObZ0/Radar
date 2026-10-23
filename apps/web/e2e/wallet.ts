import type { Page } from "@playwright/test";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";

/**
 * Installs a real EIP-1193 provider in the page (announced via EIP-6963 and
 * window.ethereum). Signing happens in the test process with a viem account,
 * so SIWE signatures are genuine secp256k1 signatures verified by the server.
 */
export async function installWallet(page: Page, pk: `0x${string}` = generatePrivateKey()) {
  const account = privateKeyToAccount(pk);
  await page.exposeFunction("__radarSign", async (message: string) => account.signMessage({ message: message.startsWith("0x") ? { raw: message as `0x${string}` } : message }));
  await page.addInitScript((address: string) => {
    let chainId = "0x1237"; // Robinhood Chain 4663 (RADAR default)
    const listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
    const emit = (e: string, ...a: unknown[]) => (listeners[e] ?? []).forEach((f) => f(...a));
    const provider = {
      isMetaMask: false,
      request: async ({ method, params }: { method: string; params?: unknown[] }) => {
        switch (method) {
          case "eth_requestAccounts":
          case "eth_accounts":
            return [address];
          case "eth_chainId":
            return chainId;
          case "net_version":
            return String(parseInt(chainId, 16));
          case "wallet_switchEthereumChain":
            chainId = (params![0] as { chainId: string }).chainId;
            emit("chainChanged", chainId);
            return null;
          case "wallet_addEthereumChain":
            return null;
          case "wallet_requestPermissions":
          case "wallet_getPermissions":
            return [{ parentCapability: "eth_accounts" }];
          case "personal_sign": {
            const [msg] = params as [string, string];
            const text = msg.startsWith("0x") ? new TextDecoder().decode(Uint8Array.from((msg.slice(2).match(/.{2}/g) ?? []).map((b) => parseInt(b, 16)))) : msg;
            return (window as unknown as { __radarSign: (m: string) => Promise<string> }).__radarSign(text);
          }
          default:
            throw Object.assign(new Error(`Unsupported method ${method}`), { code: 4200 });
        }
      },
      on: (e: string, f: (...a: unknown[]) => void) => ((listeners[e] ??= []).push(f), provider),
      removeListener: (e: string, f: (...a: unknown[]) => void) => ((listeners[e] = (listeners[e] ?? []).filter((x) => x !== f)), provider),
    };
    (window as unknown as { ethereum: unknown }).ethereum = provider;
    const info = { uuid: "7f0b6c1e-radar-test-wallet", name: "RADAR Test Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "dev.radar.testwallet" };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }, account.address);
  return account;
}

/** Connect via RainbowKit and complete Sign-In with Ethereum. */
export async function signIn(page: Page) {
  await page.getByRole("button", { name: /^connect/i }).first().click();
  const dialog = page.getByRole("dialog");
  const sign = dialog.getByRole("button", { name: /sign message|send message/i });
  const walletOption = dialog.getByText(/radar test wallet|browser wallet|injected/i).first();
  // Injected wallets may auto-connect; then RainbowKit goes straight to the SIWE step.
  await Promise.race([sign.waitFor(), walletOption.waitFor()]);
  if (!(await sign.isVisible())) await walletOption.click();
  await sign.click();
  await page.waitForResponse((r) => r.url().includes("/api/auth/verify") && r.status() === 200);
}
