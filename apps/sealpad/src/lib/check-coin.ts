import {
  decodeBundle, httpRpc, readCoin, runChecks,
  type Bundle, type ChainInput, type CheckReport, type Network, type Rpc,
} from '@sealpad/core';

/** Used by the Coin and Verify pages. Everything here runs in the visitor's browser. */

export async function loadPublished(
  network: Network,
  mint: string,
): Promise<{ bundle?: Bundle; text?: string; missing?: string }> {
  let text: string;
  try {
    const res = await fetch(`/api/records/${network}/${mint}`, { cache: 'no-store' });
    if (res.status === 404) return { missing: 'No record is published here for this address.' };
    if (!res.ok) return { missing: 'The published record could not be loaded.' };
    text = await res.text();
  } catch {
    return { missing: 'The published record could not be loaded.' };
  }
  try {
    return { text, bundle: decodeBundle(text) };
  } catch (e) {
    return { text, missing: (e as Error).message };
  }
}

export async function readChainInBrowser(
  rpc: Rpc,
  network: Network,
  mint: string,
  pool?: string,
): Promise<ChainInput> {
  try {
    const read = await readCoin(rpc, mint, pool);
    return read.kind === 'found' ? read : { kind: 'missing', network };
  } catch (e) {
    return { kind: 'unavailable', reason: `Solana could not be read: ${(e as Error).message}.` };
  }
}

export const siteRpc = (network: Network): Rpc => httpRpc(`/api/rpc/${network}`);

export async function checkCoin(opts: {
  network: Network;
  mint?: string;
  bundle?: Bundle;
  bundleMissing?: string;
  rpc?: Rpc;
}): Promise<CheckReport> {
  const { network, mint, bundle, bundleMissing } = opts;
  const chain =
    mint && bundle
      ? await readChainInBrowser(opts.rpc ?? siteRpc(network), network, mint, bundle.pool)
      : undefined;
  return runChecks({ bundle, bundleMissing, mint, chain });
}
