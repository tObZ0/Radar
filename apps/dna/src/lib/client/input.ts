/**
 * Client-side guard run BEFORE anything is sent to the server: secrets that are
 * pasted by mistake (private keys, seed phrases) never leave the browser.
 */
export function guardInput(raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const v = raw.trim();
  if (!v) return { ok: false, message: "Enter a wallet address or ENS name." };
  if (/^[0-9a-fA-F]{64}$/.test(v)) return { ok: false, message: "That looks like a private key. It was not sent anywhere. Never share it: Wallet DNA only needs a public address." };
  if (v.split(/\s+/).length >= 12) return { ok: false, message: "That looks like a seed phrase. It was not sent anywhere. Never share it: Wallet DNA only needs a public address." };
  if (/^0x[0-9a-fA-F]{64}$/.test(v)) return { ok: false, message: "That is a transaction hash (or a private key), not a wallet address." };
  if (/^0x[0-9a-fA-F]{40}$/.test(v) || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.eth$/i.test(v)) return { ok: true, value: v };
  return { ok: false, message: "Enter a 42-character address starting with 0x, or an ENS name ending in .eth." };
}
