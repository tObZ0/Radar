/**
 * Test wallet for browser automation: injects an EIP-1193 provider (announced via EIP-6963)
 * whose signing happens in Node with a throwaway private key. Read calls are forwarded to the
 * configured RPC. Never use with real funds.
 */
const { createWalletClient, http, hexToString, isHex } = require("viem");
const { privateKeyToAccount } = require("viem/accounts");

async function installTestWallet(page, { privateKey, rpcUrl, chainId }) {
  const account = privateKeyToAccount(privateKey);
  let currentChainId = chainId;
  const rpc = async (method, params) => {
    const res = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const body = await res.json();
    if (body.error) throw Object.assign(new Error(body.error.message), { code: body.error.code, data: body.error.data });
    return body.result;
  };
  const wallet = createWalletClient({ account, transport: http(rpcUrl) });

  await page.exposeFunction("__shadeWalletRequest", async ({ method, params = [] }) => {
    try {
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return { result: [account.address] };
        case "eth_chainId":
          return { result: `0x${currentChainId.toString(16)}` };
        case "wallet_switchEthereumChain":
          currentChainId = parseInt(params[0].chainId, 16);
          return { result: null };
        case "wallet_requestPermissions":
        case "wallet_getPermissions":
          return { result: [{ parentCapability: "eth_accounts" }] };
        case "personal_sign": {
          const [data] = params;
          const message = isHex(data) ? { raw: data } : data;
          return { result: await account.signMessage({ message }) };
        }
        case "eth_sendTransaction": {
          const tx = params[0];
          const hash = await wallet.sendTransaction({
            chain: null,
            to: tx.to,
            data: tx.data,
            value: tx.value ? BigInt(tx.value) : undefined,
            gas: tx.gas ? BigInt(tx.gas) : undefined,
          });
          return { result: hash };
        }
        default:
          return { result: await rpc(method, params) };
      }
    } catch (e) {
      return { error: { code: e.code ?? -32603, message: e.shortMessage ?? e.message } };
    }
  });

  await page.addInitScript(() => {
    const listeners = {};
    const provider = {
      isMetaMask: false,
      request: async (args) => {
        const r = await window.__shadeWalletRequest(args);
        if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
        if (args.method === "wallet_switchEthereumChain") (listeners.chainChanged || []).forEach((l) => l(args.params[0].chainId));
        return r.result;
      },
      on: (e, l) => ((listeners[e] ||= []).push(l), provider),
      removeListener: (e, l) => ((listeners[e] = (listeners[e] || []).filter((x) => x !== l)), provider),
    };
    const info = { uuid: "5f0e0000-0000-4000-8000-5ade5ade5ade", name: "SHADE Test Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'><rect width='1' height='1' fill='%23888'/></svg>", rdns: "xyz.shade.testwallet" };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });
  return account;
}

module.exports = { installTestWallet };
