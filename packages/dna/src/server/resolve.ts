import { getChain, getChains, parseAddress } from "@radar/chains";
import { DEMO_WALLETS } from "../sources/demo";
import { listNetworks } from "./networks";
import { getClient } from "@radar/core";
import { normalize } from "viem/ens";

export type ResolveResult =
  | { ok: true; address: string; input: string; ens?: string }
  | { ok: false; code: "EMPTY" | "PRIVATE_KEY" | "TX_HASH" | "BAD_CHECKSUM" | "INVALID" | "ENS_NOT_FOUND" | "ENS_UNAVAILABLE"; message: string };

const ENS_RE = /^[a-z0-9-_.]+\.(eth|xyz|com|org|io|app|art|club|cb\.id|base\.eth)$/i;

/**
 * Validate user input. Rejects anything that looks like a private key or seed
 * phrase with an explicit warning (Wallet DNA never needs either).
 */
export async function resolveInput(raw: string): Promise<ResolveResult> {
  const input = raw.trim();
  if (!input) return { ok: false, code: "EMPTY", message: "Enter a wallet address or ENS name." };
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(input) && !input.startsWith("0x")) return { ok: false, code: "PRIVATE_KEY", message: "That looks like a private key. Never share it. Wallet DNA only needs a public address." };
  if (input.split(/\s+/).length >= 12) return { ok: false, code: "PRIVATE_KEY", message: "That looks like a seed phrase. Never share it. Wallet DNA only needs a public address." };
  if (/^0x[0-9a-fA-F]{64}$/.test(input)) return { ok: false, code: "TX_HASH", message: "That is a transaction hash or a private key, not a wallet address. Paste a 42-character address starting with 0x." };
  if (/^0x[0-9a-fA-F]{40}$/.test(input)) {
    const a = parseAddress(input);
    if (!a) return { ok: false, code: "BAD_CHECKSUM", message: "The address checksum is invalid. Check for a mistyped character." };
    return { ok: true, address: a.toLowerCase(), input };
  }
  if (ENS_RE.test(input) || input.endsWith(".eth")) {
    const chain = getChain("ethereum");
    if (!chain) return { ok: false, code: "ENS_UNAVAILABLE", message: "ENS resolution needs an Ethereum RPC." };
    try {
      const name = normalize(input);
      const address = await getClient(chain, { timeoutMs: 8_000, retryCount: 1 }).getEnsAddress({ name });
      if (!address) return { ok: false, code: "ENS_NOT_FOUND", message: `${input} does not resolve to an address.` };
      return { ok: true, address: address.toLowerCase(), input, ens: name };
    } catch (e) {
      return { ok: false, code: "ENS_UNAVAILABLE", message: `Could not resolve ${input}: Ethereum RPC unreachable (${(e as Error).message.split("\n")[0]}).` };
    }
  }
  return { ok: false, code: "INVALID", message: "Not a valid EVM address. Addresses are 42 characters: 0x followed by 40 hex digits." };
}

export interface NetworkActivity {
  slug: string;
  name: string;
  status: "active" | "inactive" | "unknown";
  nonce?: number;
  error?: string;
}

/**
 * Network detection: a cheap RPC probe (nonce and native balance) on every
 * enabled live network. "unknown" means the RPC could not be reached; it is
 * not treated as inactivity. Token-only wallets (nonce 0, no ETH) read as
 * inactive here, so the user can still pick a network explicitly.
 */
export async function detectNetworks(address: string): Promise<NetworkActivity[]> {
  const a = address.toLowerCase();
  if (DEMO_WALLETS.some((w) => w.address === a)) return [{ slug: "demo", name: "Demo Network (synthetic data)", status: "active" }];
  const nets = listNetworks().filter((n) => !n.demo && n.status === "live");
  const chains = getChains();
  return Promise.all(
    nets.map(async (n) => {
      const c = chains.find((x) => x.slug === n.slug)!;
      try {
        const client = getClient(c, { timeoutMs: 5_000, retryCount: 0 });
        const [nonce, bal] = await Promise.all([client.getTransactionCount({ address: a as `0x${string}` }), client.getBalance({ address: a as `0x${string}` })]);
        return { slug: n.slug, name: n.name, status: nonce > 0 || bal > 0n ? "active" : "inactive", nonce } as NetworkActivity;
      } catch (e) {
        return { slug: n.slug, name: n.name, status: "unknown", error: (e as Error).message.split("\n")[0] } as NetworkActivity;
      }
    }),
  );
}
