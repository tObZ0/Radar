import { equalBytes } from './bytes';
import type { Bundle } from './bundle';
import type { ChainCoin } from './chain';
import { fingerprint } from './fingerprint';
import { decodeRecord, TOKEN_DECIMALS, type LaunchRecord } from './record';
import { ALGORITHMS, PUBLIC_KEY_BYTES, SIGNATURE_BYTES, verifyEach } from './signing';
import { verifyWalletStatement } from './wallet-statement';

export type CheckStatus = 'pass' | 'failed' | 'not-checked';
export type CheckId = 'record' | 'signature' | 'signer' | 'fingerprint' | 'solana';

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
  fingerprint?: string;
  /** `invalid`: a wallet signature is present but wrong. */
  walletTie: 'tied' | 'not-tied' | 'invalid' | 'unknown';
}

const TITLES: Record<CheckId, string> = {
  record: 'Record',
  signature: 'Signature',
  signer: 'Signer',
  fingerprint: 'Fingerprint',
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
      walletTie: 'unknown',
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

  // 2. Both signatures, over the exact bytes, whatever they say
  let signatureCheck: Check;
  if (bundle.signature.length !== SIGNATURE_BYTES || bundle.publicKey.length !== PUBLIC_KEY_BYTES)
    signatureCheck = make('signature', 'failed', `The signature or public key has the wrong length for ${ALGORITHMS}.`);
  else {
    const results = verifyEach(bundle.signature, bundle.record, bundle.publicKey);
    const details = results.map((r) => `${r.name}: ${r.valid ? 'valid' : 'not valid'}.`);
    signatureCheck = results.every((r) => r.valid)
      ? make('signature', 'pass', 'Both post-quantum signatures are valid for these bytes.', details)
      : make('signature', 'failed', 'A seal needs two valid signatures for these bytes.', details);
  }

  // 3. Signer
  let walletTie: CheckReport['walletTie'] = 'unknown';
  let signerCheck: Check;
  if (!record) signerCheck = make('signer', 'not-checked', 'Needs a readable record.');
  else {
    walletTie = !bundle.walletSignature
      ? 'not-tied'
      : !mint
        ? 'unknown'
        : verifyWalletStatement(bundle.walletSignature, record.creator, record.publicKey, mint)
          ? 'tied'
          : 'invalid';
    const tieText = {
      tied: 'Tied to the creator wallet: the wallet signed a statement naming this key and this contract address.',
      'not-tied':
        'Not tied to the creator wallet: no wallet statement was published, so anyone could have made this key and named that wallet, or reused this record for another coin.',
      invalid: 'The published wallet statement is not a valid signature by the creator wallet for this key and contract address.',
      unknown: 'Tie to the creator wallet: not checked, because no contract address was given.',
    }[walletTie];
    if (!equalBytes(bundle.publicKey, record.publicKey))
      signerCheck = make('signer', 'failed', 'The published public key is not the one in the record.', [tieText]);
    else if (walletTie === 'invalid') signerCheck = make('signer', 'failed', tieText);
    else signerCheck = make('signer', 'pass', 'The public key matches the record.', [tieText]);
  }

  // 4. Fingerprint
  const fp = fingerprint(bundle.signature);
  const fingerprintCheck = !mint
    ? make('fingerprint', 'not-checked', 'No contract address was given.', [`Fingerprint: ${fp}`])
    : mint.endsWith(fp)
      ? make('fingerprint', 'pass', `The contract address ends with ${fp}.`)
      : make('fingerprint', 'failed', `The contract address ends with ${mint.slice(-fp.length)}, not ${fp}.`);

  const checks = [
    recordCheck,
    signatureCheck,
    signerCheck,
    fingerprintCheck,
    solanaCheck(make, record, mint, input.chain),
  ];
  const seal: SealStatus = checks.some((c) => c.status === 'failed')
    ? 'failed'
    : checks.every((c) => c.status === 'pass')
      ? 'valid'
      : 'incomplete';
  return { seal, checks, record, fingerprint: fp, walletTie };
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
