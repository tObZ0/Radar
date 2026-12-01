// Test wallet for Playwright: a real EIP-1193 provider (EIP-6963 announced). Keys never enter the page:
// signing and transaction sending happen in the Node test process with viem, against the local anvil chain.
import { createWalletClient, http, hexToString } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const CHAIN = { id: 31337, name: "Local", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } };

function toBigints(types, primaryType, value) {
  const fields = types[primaryType];
  const out = {};
  for (const f of fields) {
    const v = value[f.name];
    const base = f.type.replace(/\[\]$/, "");
    if (f.type.endsWith("[]") && types[base]) out[f.name] = v.map((x) => toBigints(types, base, x));
    else if (types[f.type]) out[f.name] = toBigints(types, f.type, v);
    else if (/^u?int\d*$/.test(f.type)) out[f.name] = BigInt(v);
    else out[f.name] = v;
  }
  return out;
}

export async function installWallet(page, pk, name = "DARKPOOL Test Wallet") {
  const account = privateKeyToAccount(pk);
  const wallet = createWalletClient({ account, chain: CHAIN, transport: http(RPC) });
  const sent = [];
  await page.exposeFunction("__dpWallet", async (method, params) => {
    switch (method) {
      case "personal_sign": {
        const [msg] = params;
        return account.signMessage({ message: msg.startsWith("0x") ? { raw: msg } : msg });
      }
      case "eth_signTypedData_v4": {
        const td = typeof params[1] === "string" ? JSON.parse(params[1]) : params[1];
        const { EIP712Domain, ...types } = td.types;
        return account.signTypedData({ domain: { ...td.domain, chainId: Number(td.domain.chainId) }, types, primaryType: td.primaryType, message: toBigints(types, td.primaryType, td.message) });
      }
      case "eth_sendTransaction": {
        const [tx] = params;
        const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : undefined, gas: tx.gas ? BigInt(tx.gas) : undefined });
        sent.push(hash);
        return hash;
      }
      default: {
        const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params ?? [] }) });
        const j = await r.json();
        if (j.error) throw new Error(j.error.message);
        return j.result;
      }
    }
  });
  await page.addInitScript(({ address, name }) => {
    const chainId = "0x7a69";
    const listeners = {};
    const provider = {
      isMetaMask: false,
      request: async ({ method, params }) => {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
        if (method === "eth_chainId") return chainId;
        if (method === "net_version") return "31337";
        if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
        if (method === "wallet_requestPermissions" || method === "wallet_getPermissions") return [{ parentCapability: "eth_accounts" }];
        return window.__dpWallet(method, params ?? []);
      },
      on: (e, f) => ((listeners[e] ??= []).push(f), provider),
      removeListener: (e, f) => ((listeners[e] = (listeners[e] ?? []).filter((x) => x !== f)), provider),
    };
    window.ethereum = provider;
    const info = { uuid: "0d5e3d1a-darkpool-test-" + address.slice(2, 10), name, icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "dev.darkpool.testwallet" };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }, { address: account.address, name });
  return { account, sent };
}

export { hexToString };
