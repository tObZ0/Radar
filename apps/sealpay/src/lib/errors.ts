/** Turns wallet / RPC errors into something a person can act on. */
export function friendlyError(e: unknown, asset?: string): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  const logs = ((e as { logs?: string[] })?.logs ?? []).join(" ");
  const all = `${msg} ${logs}`;
  if (/user rejected|rejected the request|user declined|cancel/i.test(all)) return "You cancelled in your wallet. Nothing was sent.";
  if (/insufficient lamports|insufficient funds for (fee|rent)|0x1\b|custom program error: 0x1/i.test(all))
    return `There isn't enough ${asset ?? "balance"} in this wallet (you also need a little SOL for the network fee).`;
  if (/no record of a prior credit|AccountNotFound|could not find account|InvalidAccountData/i.test(all))
    return asset === "USDC" ? "This wallet doesn't hold any USDC yet." : "This wallet has no SOL yet. Add some and try again.";
  if (/blockhash not found|block height exceeded|expired/i.test(all)) return "The network took too long. Nothing was sent; please try again.";
  if (/429|Too Many Requests|rate limit/i.test(all)) return "The Solana network is busy right now. Please try again in a moment.";
  if (/Failed to fetch|NetworkError|fetch failed/i.test(all)) return "Couldn't reach the Solana network. Check your connection and try again.";
  if (/^unexpected error$/i.test(msg.trim()))
    return "Your wallet refused the transaction. The usual cause is too little SOL for the network fee: add a little SOL and try again.";
  return msg.length > 160 ? msg.slice(0, 160) + "…" : msg;
}

export const isEmail = (s?: string) => !!s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
