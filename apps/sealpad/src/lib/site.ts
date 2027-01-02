import { NETWORKS, type Network } from '@sealpad/core';

export const isNetwork = (x: unknown): x is Network => NETWORKS.includes(x as Network);

const configured = process.env.NEXT_PUBLIC_SEALPAD_NETWORK;
export const DEFAULT_NETWORK: Network = isNetwork(configured) ? configured : 'devnet';

export const MAINNET_LAUNCH_ENABLED = process.env.NEXT_PUBLIC_SEALPAD_MAINNET_LAUNCH === 'enabled';
export const LAUNCH_ALLOWED = DEFAULT_NETWORK === 'devnet' || MAINNET_LAUNCH_ENABLED;

export const toNetwork = (x: unknown): Network => (isNetwork(x) ? x : DEFAULT_NETWORK);

export const coinPath = (mint: string, network: Network) =>
  `/coin/${mint}${network === DEFAULT_NETWORK ? '' : `?network=${network}`}`;
