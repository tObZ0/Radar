-- CreateEnum
CREATE TYPE "public"."DexKind" AS ENUM ('UNISWAP_V2', 'UNISWAP_V3');

-- CreateEnum
CREATE TYPE "public"."PoolEventType" AS ENUM ('SWAP', 'MINT', 'BURN');

-- CreateEnum
CREATE TYPE "public"."DeploymentRelation" AS ENUM ('DIRECT', 'FACTORY_TRACE');

-- CreateEnum
CREATE TYPE "public"."WatchKind" AS ENUM ('TOKEN', 'WALLET', 'POOL', 'DEPLOYER');

-- CreateEnum
CREATE TYPE "public"."AlertType" AS ENUM ('WALLET_TRANSFER', 'LARGE_SWAP', 'LIQUIDITY_REMOVAL', 'NEW_CONTRACT', 'OWNERSHIP_CHANGE', 'PRICE_MOVE', 'HOLDER_CONCENTRATION');

-- CreateEnum
CREATE TYPE "public"."DeliveryChannel" AS ENUM ('IN_APP', 'WEBHOOK');

-- CreateEnum
CREATE TYPE "public"."DeliveryStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED');

-- CreateTable
CREATE TABLE "public"."User" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "preferences" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."WalletIdentity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "lastChain" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Session" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "userAgent" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AuthNonce" (
    "nonce" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "AuthNonce_pkey" PRIMARY KEY ("nonce")
);

-- CreateTable
CREATE TABLE "public"."Network" (
    "chainId" INTEGER NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Network_pkey" PRIMARY KEY ("chainId")
);

-- CreateTable
CREATE TABLE "public"."Token" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "name" TEXT,
    "symbol" TEXT,
    "decimals" INTEGER NOT NULL,
    "totalSupply" DECIMAL(78,0) NOT NULL,
    "verified" BOOLEAN,
    "deployer" TEXT,
    "creationTx" TEXT,
    "firstSeenBlock" BIGINT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Pool" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "dexId" TEXT NOT NULL,
    "kind" "public"."DexKind" NOT NULL,
    "token0" TEXT NOT NULL,
    "token1" TEXT NOT NULL,
    "fee" INTEGER,
    "createdBlock" BIGINT,
    "createdTx" TEXT,
    "createdAt" TIMESTAMP(3),
    "reserve0" DECIMAL(78,0),
    "reserve1" DECIMAL(78,0),
    "lastEventAt" TIMESTAMP(3),
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Pool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."PoolEvent" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "poolId" TEXT NOT NULL,
    "type" "public"."PoolEventType" NOT NULL,
    "txHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "blockHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "sender" TEXT,
    "recipient" TEXT,
    "amount0" DECIMAL(78,0) NOT NULL,
    "amount1" DECIMAL(78,0) NOT NULL,
    "amountUsd" DOUBLE PRECISION,

    CONSTRAINT "PoolEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."IndexedBlock" (
    "chainId" INTEGER NOT NULL,
    "number" BIGINT NOT NULL,
    "hash" TEXT NOT NULL,
    "parentHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexedBlock_pkey" PRIMARY KEY ("chainId","number")
);

-- CreateTable
CREATE TABLE "public"."IndexerCheckpoint" (
    "chainId" INTEGER NOT NULL,
    "stream" TEXT NOT NULL,
    "lastBlock" BIGINT NOT NULL,
    "lastHash" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,

    CONSTRAINT "IndexerCheckpoint_pkey" PRIMARY KEY ("chainId","stream")
);

-- CreateTable
CREATE TABLE "public"."Transaction" (
    "chainId" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT,
    "value" DECIMAL(78,0) NOT NULL,
    "status" INTEGER,
    "valueUsd" DOUBLE PRECISION,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("chainId","hash")
);

-- CreateTable
CREATE TABLE "public"."TokenTransfer" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "txHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "blockHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "value" DECIMAL(78,0) NOT NULL,
    "valueUsd" DOUBLE PRECISION,

    CONSTRAINT "TokenTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ContractDeployment" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "deployer" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "blockNumber" BIGINT,
    "timestamp" TIMESTAMP(3),
    "relation" "public"."DeploymentRelation" NOT NULL,
    "isToken" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractDeployment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ContractAnalysis" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "report" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Watchlist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Watchlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."WatchlistItem" (
    "id" TEXT NOT NULL,
    "watchlistId" TEXT NOT NULL,
    "kind" "public"."WatchKind" NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "label" TEXT,
    "note" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AlertRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "public"."AlertType" NOT NULL,
    "chainId" INTEGER NOT NULL,
    "target" TEXT NOT NULL,
    "params" JSONB NOT NULL DEFAULT '{}',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "cooldownSec" INTEGER NOT NULL DEFAULT 300,
    "lastTriggeredAt" TIMESTAMP(3),
    "lastEvaluatedAt" TIMESTAMP(3),
    "state" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AlertRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AlertEvent" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "triggeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."NotificationDelivery" (
    "id" TEXT NOT NULL,
    "alertEventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" "public"."DeliveryChannel" NOT NULL,
    "status" "public"."DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ProviderHealth" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "chainId" INTEGER,
    "ok" BOOLEAN NOT NULL,
    "latencyMs" INTEGER NOT NULL,
    "detail" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProviderHealth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."WorkerHeartbeat" (
    "name" TEXT NOT NULL,
    "lastBeat" TIMESTAMP(3) NOT NULL,
    "info" JSONB NOT NULL DEFAULT '{}',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkerHeartbeat_pkey" PRIMARY KEY ("name")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletIdentity_address_key" ON "public"."WalletIdentity"("address");

-- CreateIndex
CREATE INDEX "WalletIdentity_userId_idx" ON "public"."WalletIdentity"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "public"."Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "public"."Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "public"."Session"("expiresAt");

-- CreateIndex
CREATE INDEX "AuthNonce_expiresAt_idx" ON "public"."AuthNonce"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Network_slug_key" ON "public"."Network"("slug");

-- CreateIndex
CREATE INDEX "Token_chainId_firstSeenAt_idx" ON "public"."Token"("chainId", "firstSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "Token_chainId_address_key" ON "public"."Token"("chainId", "address");

-- CreateIndex
CREATE INDEX "Pool_chainId_token0_idx" ON "public"."Pool"("chainId", "token0");

-- CreateIndex
CREATE INDEX "Pool_chainId_token1_idx" ON "public"."Pool"("chainId", "token1");

-- CreateIndex
CREATE INDEX "Pool_chainId_discoveredAt_idx" ON "public"."Pool"("chainId", "discoveredAt");

-- CreateIndex
CREATE UNIQUE INDEX "Pool_chainId_address_key" ON "public"."Pool"("chainId", "address");

-- CreateIndex
CREATE INDEX "PoolEvent_poolId_blockNumber_idx" ON "public"."PoolEvent"("poolId", "blockNumber");

-- CreateIndex
CREATE INDEX "PoolEvent_chainId_type_timestamp_idx" ON "public"."PoolEvent"("chainId", "type", "timestamp");

-- CreateIndex
CREATE INDEX "PoolEvent_chainId_amountUsd_idx" ON "public"."PoolEvent"("chainId", "amountUsd");

-- CreateIndex
CREATE UNIQUE INDEX "PoolEvent_chainId_txHash_logIndex_key" ON "public"."PoolEvent"("chainId", "txHash", "logIndex");

-- CreateIndex
CREATE INDEX "Transaction_chainId_from_idx" ON "public"."Transaction"("chainId", "from");

-- CreateIndex
CREATE INDEX "Transaction_chainId_to_idx" ON "public"."Transaction"("chainId", "to");

-- CreateIndex
CREATE INDEX "Transaction_chainId_valueUsd_idx" ON "public"."Transaction"("chainId", "valueUsd");

-- CreateIndex
CREATE INDEX "TokenTransfer_chainId_token_blockNumber_idx" ON "public"."TokenTransfer"("chainId", "token", "blockNumber");

-- CreateIndex
CREATE INDEX "TokenTransfer_chainId_from_idx" ON "public"."TokenTransfer"("chainId", "from");

-- CreateIndex
CREATE INDEX "TokenTransfer_chainId_to_idx" ON "public"."TokenTransfer"("chainId", "to");

-- CreateIndex
CREATE INDEX "TokenTransfer_chainId_valueUsd_idx" ON "public"."TokenTransfer"("chainId", "valueUsd");

-- CreateIndex
CREATE UNIQUE INDEX "TokenTransfer_chainId_txHash_logIndex_key" ON "public"."TokenTransfer"("chainId", "txHash", "logIndex");

-- CreateIndex
CREATE INDEX "ContractDeployment_chainId_deployer_idx" ON "public"."ContractDeployment"("chainId", "deployer");

-- CreateIndex
CREATE UNIQUE INDEX "ContractDeployment_chainId_address_key" ON "public"."ContractDeployment"("chainId", "address");

-- CreateIndex
CREATE INDEX "ContractAnalysis_chainId_address_createdAt_idx" ON "public"."ContractAnalysis"("chainId", "address", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Watchlist_userId_name_key" ON "public"."Watchlist"("userId", "name");

-- CreateIndex
CREATE INDEX "WatchlistItem_chainId_address_idx" ON "public"."WatchlistItem"("chainId", "address");

-- CreateIndex
CREATE UNIQUE INDEX "WatchlistItem_watchlistId_kind_chainId_address_key" ON "public"."WatchlistItem"("watchlistId", "kind", "chainId", "address");

-- CreateIndex
CREATE INDEX "AlertRule_userId_idx" ON "public"."AlertRule"("userId");

-- CreateIndex
CREATE INDEX "AlertRule_chainId_type_enabled_idx" ON "public"."AlertRule"("chainId", "type", "enabled");

-- CreateIndex
CREATE INDEX "AlertRule_chainId_target_idx" ON "public"."AlertRule"("chainId", "target");

-- CreateIndex
CREATE INDEX "AlertEvent_ruleId_triggeredAt_idx" ON "public"."AlertEvent"("ruleId", "triggeredAt");

-- CreateIndex
CREATE UNIQUE INDEX "AlertEvent_ruleId_dedupeKey_key" ON "public"."AlertEvent"("ruleId", "dedupeKey");

-- CreateIndex
CREATE INDEX "NotificationDelivery_userId_channel_status_createdAt_idx" ON "public"."NotificationDelivery"("userId", "channel", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDelivery_alertEventId_channel_key" ON "public"."NotificationDelivery"("alertEventId", "channel");

-- CreateIndex
CREATE INDEX "ProviderHealth_provider_chainId_checkedAt_idx" ON "public"."ProviderHealth"("provider", "chainId", "checkedAt");

-- AddForeignKey
ALTER TABLE "public"."WalletIdentity" ADD CONSTRAINT "WalletIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."PoolEvent" ADD CONSTRAINT "PoolEvent_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "public"."Pool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Watchlist" ADD CONSTRAINT "Watchlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."WatchlistItem" ADD CONSTRAINT "WatchlistItem_watchlistId_fkey" FOREIGN KEY ("watchlistId") REFERENCES "public"."Watchlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AlertRule" ADD CONSTRAINT "AlertRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AlertEvent" ADD CONSTRAINT "AlertEvent_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "public"."AlertRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_alertEventId_fkey" FOREIGN KEY ("alertEventId") REFERENCES "public"."AlertEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
