/**
 * Launch one sealed coin from the command line and check it, using the same code
 * as the site. For devnet and local validators only.
 *
 *   pnpm --filter @sealpad/web rehearse -- --payer key.json --venue pump.fun|meteora
 *     [--rpc https://api.devnet.solana.com] [--name N] [--ticker T] [--out bundle.json]
 *     [--single]   leave out the optional second signature
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ed25519 } from '@noble/curves/ed25519.js';
import {
  decodeBundle, encodeBundle, encodeRecord, generateKey, httpRpc, newMintKey, PUMP_SUPPLY, readCoin, runChecks, sign, utf8, walletStatement, type Bundle, type LaunchRecord, type Venue,
} from '@sealpad/core';
import { Connection, Keypair } from '@solana/web3.js';
import { prepareLaunch, sendAndConfirm, simulate } from '../src/lib/launch';

const { values: arg } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    payer: { type: 'string' },
    venue: { type: 'string', default: 'pump.fun' },
    rpc: { type: 'string', default: 'https://api.devnet.solana.com' },
    name: { type: 'string', default: 'Sealpad Rehearsal' },
    ticker: { type: 'string', default: 'SEALED' },
    uri: { type: 'string', default: 'https://example.com/sealpad-rehearsal.json' },
    single: { type: 'boolean', default: false },
    out: { type: 'string', default: 'rehearsal.bundle.json' },
  },
});
if (!arg.payer) throw new Error('--payer <keypair.json> is required');

const connection = new Connection(arg.rpc, 'confirmed');
if ((await connection.getGenesisHash()) === '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
  throw new Error('This script does not launch on mainnet.');

const wallet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(arg.payer, 'utf8'))));
const key = generateKey(!arg.single);
const mintKey = newMintKey();
const record: LaunchRecord = {
  name: arg.name, ticker: arg.ticker, supply: PUMP_SUPPLY, creator: wallet.publicKey.toBase58(),
  mint: mintKey.address, publicKey: key.publicKey, venue: arg.venue as Venue,
};
const bytes = encodeRecord(record);
const signature = sign(bytes, key);
console.log(`creator      ${record.creator}\nmint         ${record.mint}`);

const launch = await prepareLaunch(connection, record, mintKey, arg.uri);
await simulate(connection, launch.transaction);
launch.transaction.partialSign(wallet);
const id = await sendAndConfirm(connection, launch.cosign(launch.transaction), launch.lastValidBlockHeight);
console.log(`transaction  ${id}`);

const bundle: Bundle = {
  record: bytes, signature, publicKey: key.publicKey, mint: mintKey.address, pool: launch.pool, network: 'devnet',
  walletSignature: ed25519.sign(utf8(walletStatement(record)), wallet.secretKey.slice(0, 32)),
};
writeFileSync(arg.out, encodeBundle(bundle));

// Check what was published, not what is in memory.
const published = decodeBundle(readFileSync(arg.out, 'utf8'));
// No pool hint: the chain lookup has to work from the address alone.
const read = await readCoin(httpRpc(arg.rpc), mintKey.address);
const report = runChecks({
  bundle: published,
  mint: mintKey.address,
  chain: read.kind === 'found' ? read : { kind: 'missing', network: 'this network' },
});
for (const c of report.checks) console.log(`${c.status.padEnd(12)} ${c.title}: ${c.summary}`, ...c.details.map((d) => `\n${' '.repeat(13)}${d}`));
console.log(`seal: ${report.seal}, saved: ${arg.out}`);
if (read.kind === 'found') console.log('authorities ', { mint: read.coin.mintAuthority, freeze: read.coin.freezeAuthority, update: read.coin.updateAuthority }, read.coin.curve);
process.exit(report.seal === 'valid' ? 0 : 1);
