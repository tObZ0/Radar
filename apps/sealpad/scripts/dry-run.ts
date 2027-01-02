/**
 * Simulate one sealed launch against the real programs, mainnet included, and run the
 * five checks on the accounts it would create. Nothing is sent and no SOL is needed:
 * the simulation borrows the balance of a funded public account.
 *
 *   pnpm --filter @sealpad/web dry-run --venue pump.fun|meteora [--rpc URL] [--single]
 *     [--name N] [--ticker T]
 */
import { parseArgs } from 'node:util';
import { ed25519 } from '@noble/curves/ed25519.js';
import {
  encodeRecord, generateKey, httpRpc, newMintKey, PUMP_SUPPLY, readCoin, runChecks, sign, utf8, walletStatement,
  type LaunchRecord, type Rpc, type Venue,
} from '@sealpad/core';
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { prepareLaunch } from '../src/lib/launch';

const { values: arg } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    venue: { type: 'string', default: 'pump.fun' },
    rpc: { type: 'string', default: 'https://api.mainnet-beta.solana.com' },
    /** Any account with a few SOL. This one is a well known exchange wallet. */
    from: { type: 'string', default: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9' },
    name: { type: 'string', default: 'Sealpad Dry Run' },
    ticker: { type: 'string', default: 'DRYRUN' },
    single: { type: 'boolean', default: false },
  },
});

const connection = new Connection(arg.rpc, 'confirmed');
const rpc = httpRpc(arg.rpc);
const wallet = Keypair.generate();
const key = generateKey(!arg.single);
const mintKey = newMintKey();
const record: LaunchRecord = {
  name: arg.name, ticker: arg.ticker, supply: PUMP_SUPPLY, creator: wallet.publicKey.toBase58(),
  mint: mintKey.address, publicKey: key.publicKey, venue: arg.venue as Venue,
};
const bytes = encodeRecord(record);
const launch = await prepareLaunch(connection, record, mintKey, `https://sealpad.fly.dev/api/metadata/${'0'.repeat(64)}`);
// The size of the real launch. Above 1232 bytes Solana refuses it.
const size = launch.transaction.compileMessage().serialize().length + 1 + 64 * launch.transaction.compileMessage().header.numRequiredSignatures;

console.log(`launch size ${size} of 1232 bytes`);

const lender = new PublicKey(arg.from);
const START = 1_000_000_000;
const tx = new Transaction({ feePayer: lender, blockhash: launch.transaction.recentBlockhash!, lastValidBlockHeight: launch.lastValidBlockHeight });
// The lender takes room, so the priority fee, which changes nothing else, is left out here.
tx.add(
  SystemProgram.transfer({ fromPubkey: lender, toPubkey: wallet.publicKey, lamports: START }),
  ...launch.transaction.instructions.filter((i) => !i.programId.equals(ComputeBudgetProgram.programId)),
);
const keys = tx.compileMessage().accountKeys.map((k) => k.toBase58());
const raw = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');

type Saved = { lamports: number; owner: string; data: [string, string] } | null;
const { value } = await rpc<{ value: { err: unknown; logs?: string[]; unitsConsumed?: number; accounts?: Saved[] } }>(
  'simulateTransaction',
  [raw, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: keys } }],
);
if (value.err || !value.accounts) {
  console.log((value.logs ?? []).slice(-15).join('\n'));
  throw new Error(`Rejected: ${JSON.stringify(value.err)}`);
}
const after = new Map(keys.map((k, i) => [k, value.accounts![i] ?? null]));

/** The chain as it would be after the launch. */
const then: Rpc = async <T>(method: string, params: unknown[]) => {
  if (method === 'getAccountInfo' && after.has(params[0] as string)) return { value: after.get(params[0] as string) } as T;
  if (method === 'getMultipleAccounts') return { value: (params[0] as string[]).map((k) => after.get(k) ?? null) } as T;
  return rpc<T>(method, params);
};
const read = await readCoin(then, mintKey.address, launch.pool);
const report = runChecks({
  bundle: {
    record: bytes, signature: sign(bytes, key), publicKey: key.publicKey, mint: mintKey.address, pool: launch.pool, network: 'mainnet',
    walletSignature: ed25519.sign(utf8(walletStatement(record)), wallet.secretKey.slice(0, 32)),
  },
  mint: mintKey.address,
  chain: read.kind === 'found' ? read : { kind: 'missing', network: 'mainnet' },
});
for (const c of report.checks) console.log(`${c.status.padEnd(12)} ${c.title}: ${c.summary}`, ...c.details);
if (read.kind === 'found') console.log('authorities', { mint: read.coin.mintAuthority, freeze: read.coin.freezeAuthority, update: read.coin.updateAuthority }, 'price', read.coin.curve?.priceSol);
console.log(`${arg.venue}: seal ${report.seal}; accounts cost ${(START - after.get(record.creator)!.lamports) / 1e9} SOL; ${value.unitsConsumed} compute units`);
process.exit(report.seal === 'valid' && size <= 1232 ? 0 : 1);
