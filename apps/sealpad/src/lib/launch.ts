import {
  ActivationType,
  BaseFeeMode,
  buildCurveWithMarketCap,
  CollectFeeMode,
  deriveDbcPoolAddress,
  DynamicBondingCurveClient,
  MigrationFeeOption,
  MigrationOption,
  TokenAuthorityOption,
  TokenDecimal,
  TokenType,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import * as pumpModule from '@pump-fun/pump-sdk';
import { type LaunchRecord, type MintKey } from '@sealpad/core';
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { METEORA_DEFAULTS } from './meteora-defaults';

// The package is CommonJS to Node and ESM to bundlers; accept either shape.
const { PumpSdk } = (Reflect.get(pumpModule, 'default') ?? pumpModule) as typeof pumpModule;

const WSOL = new PublicKey('So11111111111111111111111111111111111111112');

export const connectTo = (url: string) => new Connection(url, 'confirmed');

export interface PreparedLaunch {
  transaction: Transaction;
  /** Signs for everything except the wallet. Call it after the wallet has signed. */
  cosign: (signedByWallet: Transaction) => Transaction;
  lastValidBlockHeight: number;
  /** Meteora pool address, known in advance. */
  pool?: string;
}

export async function prepareLaunch(
  connection: Connection,
  record: LaunchRecord,
  mintKey: MintKey,
  uri: string,
): Promise<PreparedLaunch> {
  const mint = new PublicKey(mintKey.publicKey);
  const creator = new PublicKey(record.creator);
  const transaction = new Transaction();
  let config: Keypair | undefined;
  let pool: string | undefined;

  if (record.venue === 'pump.fun') {
    transaction.add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 }),
      await new PumpSdk().createV2Instruction({
        mint,
        name: record.name,
        symbol: record.ticker,
        uri,
        creator,
        user: creator,
        mayhemMode: false,
      }),
    );
  } else {
    config = Keypair.generate();
    const launch = await new DynamicBondingCurveClient(connection, 'confirmed').partner.createConfigAndPool({
      ...meteoraCurve(Number(record.supply)),
      config: config.publicKey,
      feeClaimer: creator,
      leftoverReceiver: creator,
      quoteMint: WSOL,
      payer: creator,
      preCreatePoolParam: {
        name: record.name,
        symbol: record.ticker,
        uri,
        poolCreator: creator,
        baseMint: mint,
      },
    });
    transaction.add(...launch.instructions);
    pool = deriveDbcPoolAddress(WSOL, mint, config.publicKey).toBase58();
  }

  const latest = await connection.getLatestBlockhash('confirmed');
  transaction.feePayer = creator;
  transaction.recentBlockhash = latest.blockhash;
  return {
    transaction,
    pool,
    lastValidBlockHeight: latest.lastValidBlockHeight,
    // Wallets may add instructions (spending guards, priority fees) before they
    // sign, so our signatures must cover the message the wallet returned.
    cosign: (signed) => {
      if (config) signed.partialSign(config);
      signed.addSignature(mint, Buffer.from(mintKey.sign(signed.serializeMessage())));
      return signed;
    },
  };
}

export function meteoraCurve(supply: number) {
  return buildCurveWithMarketCap({
    initialMarketCap: METEORA_DEFAULTS.startMarketCapSol,
    migrationMarketCap: METEORA_DEFAULTS.endMarketCapSol,
    activationType: ActivationType.Timestamp,
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
      tokenQuoteDecimal: 9,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: supply,
      leftover: 0,
    },
    fee: {
      baseFeeParams: {
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: {
          startingFeeBps: METEORA_DEFAULTS.tradingFeeBps,
          endingFeeBps: METEORA_DEFAULTS.tradingFeeBps,
          numberOfPeriod: 0,
          totalDuration: 0,
        },
      },
      dynamicFeeEnabled: false,
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage: 0,
      poolCreationFee: 0,
      enableFirstSwapWithMinFee: false,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: MigrationFeeOption.FixedBps100,
      migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
    },
    // Liquidity stays locked for good, so it cannot be pulled after migration.
    liquidityDistribution: {
      partnerPermanentLockedLiquidityPercentage: 0,
      partnerLiquidityPercentage: 0,
      creatorPermanentLockedLiquidityPercentage: 100,
      creatorLiquidityPercentage: 0,
    },
    lockedVesting: {
      totalLockedVestingAmount: 0,
      numberOfVestingPeriod: 0,
      cliffUnlockAmount: 0,
      totalVestingDuration: 0,
      cliffDurationFromMigrationTime: 0,
    },
  });
}

/** Simulate without signatures, so a doomed launch never reaches the wallet. */
export async function simulate(connection: Connection, tx: Transaction): Promise<void> {
  const { value } = await connection.simulateTransaction(tx);
  if (!value.err) return;
  const logs = (value.logs ?? []).join('\n');
  if (value.err === 'AccountNotFound' || /insufficient (lamports|funds)/i.test(logs))
    throw new Error('The creator wallet does not have enough SOL for this launch.');
  const line = (value.logs ?? []).filter((l) => /Error|failed/i.test(l)).slice(-1)[0];
  throw new Error(`Solana would reject this launch: ${line ?? JSON.stringify(value.err)}`);
}

export class LaunchExpired extends Error {}

/** Send and wait for confirmation by polling, resending until it lands or expires. */
export async function sendAndConfirm(
  connection: Connection,
  signed: Transaction,
  lastValidBlockHeight: number,
): Promise<string> {
  const raw = signed.serialize();
  const id = await connection.sendRawTransaction(raw, { preflightCommitment: 'confirmed' });
  for (;;) {
    // Read the height first: if it has passed, the status read below is final.
    const expired = (await connection.getBlockHeight('confirmed')) > lastValidBlockHeight;
    const { value } = await connection.getSignatureStatuses([id]);
    const status = value[0];
    if (status?.err) throw new Error(`The launch failed on Solana: ${JSON.stringify(status.err)}`);
    if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized')
      return id;
    if (expired)
      throw new LaunchExpired('The launch did not land in time. Nothing was created; you can try again.');
    await new Promise((r) => setTimeout(r, 1500));
    await connection.sendRawTransaction(raw, { skipPreflight: true }).catch(() => undefined);
  }
}
