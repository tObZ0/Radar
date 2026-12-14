-- CreateEnum
CREATE TYPE "public"."WatchKind" AS ENUM ('RUNE', 'WALLET', 'TX');

-- CreateEnum
CREATE TYPE "public"."AlertType" AS ENUM ('WALLET_ACTIVITY', 'WHALE_TRANSFER', 'NEW_ETCHING', 'CONCENTRATION_CHANGE', 'VOLUME_SPIKE', 'WALLET_DISTRIBUTING');

-- CreateEnum
CREATE TYPE "public"."DeliveryChannel" AS ENUM ('IN_APP', 'WEBHOOK', 'EMAIL', 'TELEGRAM');

-- CreateEnum
CREATE TYPE "public"."DeliveryStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "public"."IndexerState" (
    "id" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "startHeight" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "runeCount" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),

    CONSTRAINT "IndexerState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Block" (
    "height" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "prevHash" TEXT NOT NULL,
    "time" TIMESTAMP(3) NOT NULL,
    "txCount" INTEGER NOT NULL,
    "runestones" INTEGER NOT NULL,
    "cenotaphs" INTEGER NOT NULL,
    "etchings" INTEGER NOT NULL,
    "mints" INTEGER NOT NULL,
    "indexedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Block_pkey" PRIMARY KEY ("height")
);

-- CreateTable
CREATE TABLE "public"."Rune" (
    "id" TEXT NOT NULL,
    "block" INTEGER NOT NULL,
    "txIndex" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "runeValue" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "spacedName" TEXT NOT NULL,
    "spacers" INTEGER NOT NULL,
    "symbol" TEXT,
    "divisibility" INTEGER NOT NULL,
    "premine" DECIMAL(40,0) NOT NULL,
    "termsAmount" DECIMAL(40,0),
    "termsCap" DECIMAL(40,0),
    "heightStart" BIGINT,
    "heightEnd" BIGINT,
    "offsetStart" BIGINT,
    "offsetEnd" BIGINT,
    "mintStart" BIGINT,
    "mintEnd" BIGINT,
    "mintable" BOOLEAN NOT NULL,
    "turbo" BOOLEAN NOT NULL,
    "cenotaph" BOOLEAN NOT NULL,
    "etchingTx" TEXT NOT NULL,
    "etchedAt" TIMESTAMP(3) NOT NULL,
    "commitTx" TEXT,
    "commitFunder" TEXT,
    "mints" DECIMAL(40,0) NOT NULL DEFAULT 0,
    "burned" DECIMAL(40,0) NOT NULL DEFAULT 0,
    "minted" DECIMAL(40,0) NOT NULL DEFAULT 0,
    "maxSupply" DECIMAL(40,0) NOT NULL,
    "holders" INTEGER NOT NULL DEFAULT 0,
    "txCount" INTEGER NOT NULL DEFAULT 0,
    "lastActivity" INTEGER,
    "complete" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rune_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RuneOutput" (
    "outpoint" TEXT NOT NULL,
    "runeId" TEXT NOT NULL,
    "txid" TEXT NOT NULL,
    "vout" INTEGER NOT NULL,
    "owner" TEXT NOT NULL,
    "amount" DECIMAL(40,0) NOT NULL,
    "height" INTEGER NOT NULL,
    "spentTxid" TEXT,
    "spentHeight" INTEGER,

    CONSTRAINT "RuneOutput_pkey" PRIMARY KEY ("outpoint","runeId")
);

-- CreateTable
CREATE TABLE "public"."RuneTx" (
    "txid" TEXT NOT NULL,
    "runeId" TEXT NOT NULL,
    "height" INTEGER NOT NULL,
    "txIndex" INTEGER NOT NULL,
    "time" TIMESTAMP(3) NOT NULL,
    "minted" DECIMAL(40,0) NOT NULL,
    "premine" DECIMAL(40,0) NOT NULL,
    "burned" DECIMAL(40,0) NOT NULL,
    "moved" DECIMAL(40,0) NOT NULL,
    "senders" INTEGER NOT NULL,
    "receivers" INTEGER NOT NULL,
    "artifact" TEXT NOT NULL,
    "isEtching" BOOLEAN NOT NULL DEFAULT false,
    "isMint" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RuneTx_pkey" PRIMARY KEY ("txid","runeId")
);

-- CreateTable
CREATE TABLE "public"."AddressDelta" (
    "txid" TEXT NOT NULL,
    "runeId" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "delta" DECIMAL(40,0) NOT NULL,
    "height" INTEGER NOT NULL,
    "txIndex" INTEGER NOT NULL,
    "time" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AddressDelta_pkey" PRIMARY KEY ("txid","runeId","owner")
);

-- CreateTable
CREATE TABLE "public"."Holding" (
    "owner" TEXT NOT NULL,
    "runeId" TEXT NOT NULL,
    "balance" DECIMAL(40,0) NOT NULL,
    "firstHeight" INTEGER NOT NULL,
    "lastHeight" INTEGER NOT NULL,
    "txCount" INTEGER NOT NULL,

    CONSTRAINT "Holding_pkey" PRIMARY KEY ("owner","runeId")
);

-- CreateTable
CREATE TABLE "public"."HolderSnapshot" (
    "id" BIGSERIAL NOT NULL,
    "runeId" TEXT NOT NULL,
    "height" INTEGER NOT NULL,
    "holders" INTEGER NOT NULL,
    "top1Share" DOUBLE PRECISION NOT NULL,
    "top10Share" DOUBLE PRECISION NOT NULL,
    "hhi" DOUBLE PRECISION NOT NULL,
    "gini" DOUBLE PRECISION NOT NULL,
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HolderSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BtcPrice" (
    "id" BIGSERIAL NOT NULL,
    "usd" DOUBLE PRECISION NOT NULL,
    "source" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BtcPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."MarketQuote" (
    "id" BIGSERIAL NOT NULL,
    "runeId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "priceSats" DOUBLE PRECISION,
    "floorSats" DOUBLE PRECISION,
    "volume24hSats" DOUBLE PRECISION,
    "marketCapSats" DOUBLE PRECISION,
    "listings" INTEGER,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "displayName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "preferences" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Session" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "userAgent" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."LoginAttempt" (
    "id" BIGSERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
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
    "ref" TEXT NOT NULL,
    "label" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ResearchNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "subject" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AiQuery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" JSONB NOT NULL,
    "toolCalls" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "ms" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiQuery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AlertRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "public"."AlertType" NOT NULL,
    "target" TEXT,
    "params" JSONB NOT NULL DEFAULT '{}',
    "channels" TEXT[] DEFAULT ARRAY['IN_APP']::TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "cooldownSec" INTEGER NOT NULL DEFAULT 0,
    "cursorHeight" INTEGER,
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
    "height" INTEGER,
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
    "id" BIGSERIAL NOT NULL,
    "provider" TEXT NOT NULL,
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
CREATE UNIQUE INDEX "Block_hash_key" ON "public"."Block"("hash");

-- CreateIndex
CREATE INDEX "Block_time_idx" ON "public"."Block"("time");

-- CreateIndex
CREATE UNIQUE INDEX "Rune_number_key" ON "public"."Rune"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Rune_name_key" ON "public"."Rune"("name");

-- CreateIndex
CREATE INDEX "Rune_block_txIndex_idx" ON "public"."Rune"("block", "txIndex");

-- CreateIndex
CREATE INDEX "Rune_etchedAt_idx" ON "public"."Rune"("etchedAt");

-- CreateIndex
CREATE INDEX "Rune_holders_idx" ON "public"."Rune"("holders");

-- CreateIndex
CREATE INDEX "Rune_txCount_idx" ON "public"."Rune"("txCount");

-- CreateIndex
CREATE INDEX "Rune_lastActivity_idx" ON "public"."Rune"("lastActivity");

-- CreateIndex
CREATE INDEX "Rune_spacedName_idx" ON "public"."Rune"("spacedName");

-- CreateIndex
CREATE INDEX "RuneOutput_owner_spentHeight_idx" ON "public"."RuneOutput"("owner", "spentHeight");

-- CreateIndex
CREATE INDEX "RuneOutput_runeId_spentHeight_idx" ON "public"."RuneOutput"("runeId", "spentHeight");

-- CreateIndex
CREATE INDEX "RuneOutput_height_idx" ON "public"."RuneOutput"("height");

-- CreateIndex
CREATE INDEX "RuneOutput_spentHeight_idx" ON "public"."RuneOutput"("spentHeight");

-- CreateIndex
CREATE INDEX "RuneTx_runeId_height_idx" ON "public"."RuneTx"("runeId", "height");

-- CreateIndex
CREATE INDEX "RuneTx_height_idx" ON "public"."RuneTx"("height");

-- CreateIndex
CREATE INDEX "RuneTx_time_idx" ON "public"."RuneTx"("time");

-- CreateIndex
CREATE INDEX "RuneTx_runeId_moved_idx" ON "public"."RuneTx"("runeId", "moved");

-- CreateIndex
CREATE INDEX "AddressDelta_owner_height_idx" ON "public"."AddressDelta"("owner", "height");

-- CreateIndex
CREATE INDEX "AddressDelta_runeId_height_idx" ON "public"."AddressDelta"("runeId", "height");

-- CreateIndex
CREATE INDEX "AddressDelta_height_idx" ON "public"."AddressDelta"("height");

-- CreateIndex
CREATE INDEX "Holding_runeId_balance_idx" ON "public"."Holding"("runeId", "balance");

-- CreateIndex
CREATE INDEX "Holding_owner_idx" ON "public"."Holding"("owner");

-- CreateIndex
CREATE INDEX "HolderSnapshot_runeId_takenAt_idx" ON "public"."HolderSnapshot"("runeId", "takenAt");

-- CreateIndex
CREATE UNIQUE INDEX "HolderSnapshot_runeId_height_key" ON "public"."HolderSnapshot"("runeId", "height");

-- CreateIndex
CREATE INDEX "BtcPrice_at_idx" ON "public"."BtcPrice"("at");

-- CreateIndex
CREATE INDEX "MarketQuote_runeId_fetchedAt_idx" ON "public"."MarketQuote"("runeId", "fetchedAt");

-- CreateIndex
CREATE INDEX "MarketQuote_fetchedAt_idx" ON "public"."MarketQuote"("fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "public"."User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "public"."Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "public"."Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "public"."Session"("expiresAt");

-- CreateIndex
CREATE INDEX "LoginAttempt_key_at_idx" ON "public"."LoginAttempt"("key", "at");

-- CreateIndex
CREATE UNIQUE INDEX "Watchlist_userId_name_key" ON "public"."Watchlist"("userId", "name");

-- CreateIndex
CREATE INDEX "WatchlistItem_kind_ref_idx" ON "public"."WatchlistItem"("kind", "ref");

-- CreateIndex
CREATE UNIQUE INDEX "WatchlistItem_watchlistId_kind_ref_key" ON "public"."WatchlistItem"("watchlistId", "kind", "ref");

-- CreateIndex
CREATE INDEX "ResearchNote_userId_updatedAt_idx" ON "public"."ResearchNote"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "ResearchNote_subject_idx" ON "public"."ResearchNote"("subject");

-- CreateIndex
CREATE INDEX "AiQuery_userId_createdAt_idx" ON "public"."AiQuery"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AlertRule_userId_idx" ON "public"."AlertRule"("userId");

-- CreateIndex
CREATE INDEX "AlertRule_type_enabled_idx" ON "public"."AlertRule"("type", "enabled");

-- CreateIndex
CREATE INDEX "AlertRule_target_idx" ON "public"."AlertRule"("target");

-- CreateIndex
CREATE INDEX "AlertEvent_ruleId_triggeredAt_idx" ON "public"."AlertEvent"("ruleId", "triggeredAt");

-- CreateIndex
CREATE UNIQUE INDEX "AlertEvent_ruleId_dedupeKey_key" ON "public"."AlertEvent"("ruleId", "dedupeKey");

-- CreateIndex
CREATE INDEX "NotificationDelivery_userId_channel_readAt_createdAt_idx" ON "public"."NotificationDelivery"("userId", "channel", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_channel_status_idx" ON "public"."NotificationDelivery"("channel", "status");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDelivery_alertEventId_channel_key" ON "public"."NotificationDelivery"("alertEventId", "channel");

-- CreateIndex
CREATE INDEX "ProviderHealth_provider_checkedAt_idx" ON "public"."ProviderHealth"("provider", "checkedAt");

-- AddForeignKey
ALTER TABLE "public"."Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Watchlist" ADD CONSTRAINT "Watchlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."WatchlistItem" ADD CONSTRAINT "WatchlistItem_watchlistId_fkey" FOREIGN KEY ("watchlistId") REFERENCES "public"."Watchlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ResearchNote" ADD CONSTRAINT "ResearchNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AiQuery" ADD CONSTRAINT "AiQuery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AlertRule" ADD CONSTRAINT "AlertRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AlertEvent" ADD CONSTRAINT "AlertEvent_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "public"."AlertRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_alertEventId_fkey" FOREIGN KEY ("alertEventId") REFERENCES "public"."AlertEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
