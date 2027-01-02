import { ed25519 } from '@noble/curves/ed25519.js';
import type { Page } from '@playwright/test';
import { Keypair, Transaction } from '@solana/web3.js';

/** A Wallet Standard wallet that really signs, with a key held by the test. */
export async function installWallet(page: Page, keypair: Keypair): Promise<void> {
  await page.exposeFunction('testSignMessage', (m: number[]) => [
    ...ed25519.sign(Uint8Array.from(m), keypair.secretKey.slice(0, 32)),
  ]);
  await page.exposeFunction('testSignTransaction', (t: number[]) => {
    const tx = Transaction.from(Uint8Array.from(t));
    tx.partialSign(keypair);
    return [...tx.serialize({ requireAllSignatures: false })];
  });
  await page.addInitScript(
    ({ address, publicKey }) => {
      const w = window as unknown as Record<string, (b: number[]) => Promise<number[]>>;
      const chains = ['solana:devnet', 'solana:mainnet'];
      const account = {
        address, publicKey: Uint8Array.from(publicKey), chains,
        features: ['solana:signMessage', 'solana:signTransaction'],
      };
      const wallet = {
        version: '1.0.0', name: 'Test Wallet', icon: 'data:image/svg+xml;base64,PHN2Zy8+', chains, accounts: [] as unknown[],
        features: {
          'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: (wallet.accounts = [account]) }) },
          'standard:disconnect': { version: '1.0.0', disconnect: async () => undefined },
          'standard:events': { version: '1.0.0', on: () => () => undefined },
          'solana:signMessage': {
            version: '1.0.0',
            signMessage: async ({ message }: { message: Uint8Array }) => [
              { signedMessage: message, signature: Uint8Array.from(await w.testSignMessage!([...message])) },
            ],
          },
          'solana:signTransaction': {
            version: '1.0.0', supportedTransactionVersions: ['legacy', 0],
            signTransaction: async ({ transaction }: { transaction: Uint8Array }) => [
              { signedTransaction: Uint8Array.from(await w.testSignTransaction!([...transaction])) },
            ],
          },
        },
      };
      const register = ({ register }: { register: (x: unknown) => void }) => register(wallet);
      window.addEventListener('wallet-standard:app-ready', (e) => register((e as CustomEvent).detail));
      window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }));
    },
    { address: keypair.publicKey.toBase58(), publicKey: [...keypair.publicKey.toBytes()] },
  );
}
