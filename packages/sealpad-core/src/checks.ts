import { equalBytes } from './bytes';
import type { Bundle } from './bundle';
import type { ChainCoin } from './chain';
import { decodeRecord, TOKEN_DECIMALS, type LaunchRecord } from './record';
import { verifyEach } from './signing';
import { verifyWalletStatement } from './wallet-statement';

export type CheckStatus = 'pass' | 'failed' | 'not-checked';
export type CheckId = 'record' | 'signature' | 'signer' | 'address' | 'solana';

export interface Check {
  id: CheckId;
  title: string;
  status: CheckStatus;
  summary: string;
  details: string[];
}

/** What reading the chain produced. An error means it could not be tested. */
export type ChainInput =
  | { kind: 'found'; coin: ChainCoin }
  | { kind: 'missing'; network: string }
  | { kind: 'unavailable'; reason: string };

export interface CheckInput {
  /** Absent when no record could be loaded; say why in `bundleMissing`. */
  bundle?: Bundle;
  bundleMissing?: string;
  mint?: string;
  chain?: ChainInput;
}

/** `valid` needs all five to pass. Anything untested makes it `incomplete`. */
export type SealStatus = 'valid' | 'failed' | 'incomplete';

export interface CheckReport {
  seal: SealStatus;
  checks: Check[];
  record?: LaunchRecord;
}

const TITLES: Record<CheckId, string> = {
  record: 'Record',
  signature: 'Signature',
  signer: 'Signer',
  address: 'Address',
  solana: 'Solana',
};

export function runChecks(input: CheckInput): CheckReport {
  const { bundle, mint } = input;
  const make = (id: CheckId, status: CheckStatus, summary: string, details: string[] = []): Check => ({
    id,
    title: TITLES[id],
    status,
    summary,
    details,
  });

  if (!bundle) {
    const why = input.bundleMissing ?? 'No record was loaded.';
    return {
      seal: 'incomplete',
      checks: (Object.keys(TITLES) as CheckId[]).map((id) =>
        make(id, 'not-checked', id === 'record' ? why : 'Needs a published record.'),
      ),
    };
  }

  // 1. Record
  let record: LaunchRecord | undefined;
  let recordCheck: Check;
  try {
    record = decodeRecord(bundle.record);
    recordCheck = make('record', 'pass', `Loaded ${bundle.record.length} published bytes in the expected form.`);
  } catch (e) {
    recordCheck = make('record', 'failed', (e as Error).message);
  }

  // 2. Every signature the key calls for, over the exact bytes, whatever they say
  const results = verifyEach(bundle.signature, bundle.record, bundle.publicKey);
  const details = results.map((r) => `${r.name}: ${r.valid ? 'valid' : 'not valid'}.`);
  const signatureCheck = !results.length
    ? make('signature', 'failed', 'The signature or public key has the wrong length.')
    : results.every((r) => r.valid)
      ? make(
          'signature',
          'pass',
          results.length > 1
            ? 'Both post-quantum signatures are valid for these bytes.'
            : 'The post-quantum signature is valid for these bytes.',
          details,
        )
      : make('signature', 'failed', 'Not every signature is valid for these bytes.', details);

  // 3. Signer
  let signerCheck: Check;
  if (!record) signerCheck = make('signer', 'not-checked', 'Needs a readable record.');
  else if (!equalBytes(bundle.publicKey, record.publicKey))
    signerCheck = make('signer', 'failed', 'The published public key is not the one in the record.');
  else if (!bundle.walletSignature)
    signerCheck = make('signer', 'failed', 'The creator wallet did not vouch for this key, so anyone could have made it.');
  else if (!verifyWalletStatement(bundle.walletSignature, record))
    signerCheck = make('signer', 'failed', 'The wallet statement is not a valid signature by the creator wallet for this key and coin.');
  else
    signerCheck = make('signer', 'pass', 'The creator wallet vouched for this key and this coin.', [
      `Wallet: ${record.creator}`,
    ]);

  // 4. Address
  const addressCheck = !record
    ? make('address', 'not-checked', 'Needs a readable record.')
    : !mint
      ? make('address', 'not-checked', 'No contract address was given.', [`The record is for ${record.mint}.`])
      : mint === record.mint
        ? make('address', 'pass', 'The record names this contract address.')
        : make('address', 'failed', `The record is for another coin: ${record.mint}.`);

  const checks = [
    recordCheck,
    signatureCheck,
    signerCheck,
    addressCheck,
    solanaCheck(make, record, mint, input.chain),
  ];
  const seal: SealStatus = checks.some((c) => c.status === 'failed')
    ? 'failed'
    : checks.every((c) => c.status === 'pass')
      ? 'valid'
      : 'incomplete';
  return { seal, checks, record };
}

// 5. Solana
function solanaCheck(
  make: (id: CheckId, status: CheckStatus, summary: string, details?: string[]) => Check,
  record: LaunchRecord | undefined,
  mint: string | undefined,
  chain: ChainInput | undefined,
): Check {
  const notChecked = (why: string) => make('solana', 'not-checked', why);
  if (!mint) return notChecked('No contract address was given.');
  if (!chain) return notChecked('Solana was not read.');
  if (chain.kind === 'unavailable') return notChecked(chain.reason);
  if (chain.kind === 'missing')
    return make('solana', 'failed', `There is no token at this address on ${chain.network}.`);
  if (!record) return notChecked('Needs a readable record.');

  const { coin } = chain;
  const mismatches: string[] = [];
  const unknown: string[] = [];
  const matches: string[] = [];
  const compare = (label: string, wanted: string, got: string | undefined, why?: string) => {
    if (got === undefined) unknown.push(`${label}: not checked. ${why ?? 'It could not be read.'}`);
    else if (got === wanted) matches.push(`${label}: matches (${wanted}).`);
    else mismatches.push(`${label}: the record says ${wanted}, Solana says ${got}.`);
  };

  compare('Mint', mint, coin.mint);
  compare('Name', record.name, coin.name, coin.metadataProblem);
  compare('Ticker', record.ticker, coin.ticker, coin.metadataProblem);
  if (coin.creatorIsProgram && coin.creator !== record.creator)
    unknown.push(
      `Creator: not checked. The venue now lists a program account (${coin.creator}), for example for fee sharing, so the original creator cannot be read.`,
    );
  else compare('Creator', record.creator, coin.creator, coin.creatorProblem);
  compare('Trade venue', record.venue, coin.venue, coin.creatorProblem);

  const recorded = BigInt(record.supply) * 10n ** BigInt(TOKEN_DECIMALS);
  if (coin.decimals !== TOKEN_DECIMALS)
    mismatches.push(`Decimals: expected ${TOKEN_DECIMALS}, Solana says ${coin.decimals}.`);
  else if (coin.supply > recorded)
    mismatches.push(`Supply: more tokens exist than the record says (${record.supply}).`);
  else if (coin.supply < recorded)
    matches.push(`Supply: lower than the recorded ${record.supply}; tokens may have been burned.`);
  else matches.push(`Supply: matches (${record.supply}).`);

  const details = [...mismatches, ...unknown, ...matches];
  if (mismatches.length) return make('solana', 'failed', 'Solana does not match the record.', details);
  if (unknown.length) return make('solana', 'not-checked', 'Part of this check could not be done.', details);
  return make('solana', 'pass', 'The coin on Solana matches the record.', details);
}
