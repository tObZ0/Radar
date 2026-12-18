-- CreateEnum
CREATE TYPE "public"."RuneEventKind" AS ENUM ('ETCHING', 'MINT', 'TRANSFER', 'BURN', 'CENOTAPH');

-- CreateEnum
CREATE TYPE "public"."EventStatus" AS ENUM ('DETECTED', 'ANALYZING', 'OBSERVED', 'ROUTINE', 'FAILED');

-- CreateEnum
CREATE TYPE "public"."PostStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'PUBLISHING', 'PUBLISHED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "public"."JobStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "public"."ProposalStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'EXECUTING', 'EXECUTED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "public"."Block" (
    "height" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "prevHash" TEXT NOT NULL,
    "time" TIMESTAMP(3) NOT NULL,
    "bits" INTEGER NOT NULL,
    "txCount" INTEGER NOT NULL,
    "size" INTEGER NOT NULL,
    "weight" INTEGER NOT NULL,
    "coinbaseTag" TEXT,
    "rewardSats" BIGINT NOT NULL,
    "totalFeesSats" BIGINT,
    "medianFeeRate" DOUBLE PRECISION,
    "pool" TEXT,
    "runestones" INTEGER NOT NULL,
    "cenotaphs" INTEGER NOT NULL,
    "etchings" INTEGER NOT NULL,
    "mints" INTEGER NOT NULL,
    "transfers" INTEGER NOT NULL,
    "burns" INTEGER NOT NULL,
    "inscriptions" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "indexedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Block_pkey" PRIMARY KEY ("height")
);

-- CreateTable
CREATE TABLE "public"."Rune" (
    "id" TEXT NOT NULL,
    "number" DECIMAL(40,0) NOT NULL,
    "name" TEXT NOT NULL,
    "spacedName" TEXT NOT NULL,
    "symbol" TEXT,
    "divisibility" INTEGER NOT NULL,
    "spacers" INTEGER NOT NULL,
    "premine" DECIMAL(40,0) NOT NULL,
    "termsAmount" DECIMAL(40,0),
    "termsCap" DECIMAL(40,0),
    "termsHeightStart" BIGINT,
    "termsHeightEnd" BIGINT,
    "termsOffsetStart" BIGINT,
    "termsOffsetEnd" BIGINT,
    "turbo" BOOLEAN NOT NULL DEFAULT false,
    "cenotaph" BOOLEAN NOT NULL DEFAULT false,
    "reservedName" BOOLEAN NOT NULL DEFAULT false,
    "etchingTxid" TEXT NOT NULL,
    "etchingHeight" INTEGER NOT NULL,
    "etchingTime" TIMESTAMP(3),
    "commitmentInput" INTEGER,
    "commitmentStatus" TEXT NOT NULL DEFAULT 'unverified',
    "observedEtching" BOOLEAN NOT NULL DEFAULT true,
    "mintsObserved" INTEGER NOT NULL DEFAULT 0,
    "transfersObserved" INTEGER NOT NULL DEFAULT 0,
    "burnsObserved" INTEGER NOT NULL DEFAULT 0,
    "firstSeenHeight" INTEGER NOT NULL,
    "lastActivityHeight" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rune_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RuneEvent" (
    "id" BIGSERIAL NOT NULL,
    "kind" "public"."RuneEventKind" NOT NULL,
    "runeId" TEXT,
    "txid" TEXT NOT NULL,
    "txIndex" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "blockHeight" INTEGER NOT NULL,
    "amount" DECIMAL(40,0),
    "vout" INTEGER,
    "address" TEXT,
    "details" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RuneEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RuneBlockStat" (
    "runeId" TEXT NOT NULL,
    "blockHeight" INTEGER NOT NULL,
    "mints" INTEGER NOT NULL DEFAULT 0,
    "transfers" INTEGER NOT NULL DEFAULT 0,
    "burns" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RuneBlockStat_pkey" PRIMARY KEY ("runeId","blockHeight")
);

-- CreateTable
CREATE TABLE "public"."Inscription" (
    "id" TEXT NOT NULL,
    "txid" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "input" INTEGER NOT NULL,
    "blockHeight" INTEGER NOT NULL,
    "txIndex" INTEGER NOT NULL,
    "time" TIMESTAMP(3) NOT NULL,
    "contentType" TEXT,
    "contentEncoding" TEXT,
    "contentLength" INTEGER NOT NULL,
    "metaprotocol" TEXT,
    "protocol" TEXT,
    "protocolOp" TEXT,
    "protocolTick" TEXT,
    "parents" TEXT[],
    "delegate" TEXT,
    "pointer" TEXT,
    "initialVout" INTEGER,
    "initialAddress" TEXT,
    "preview" TEXT,
    "content" BYTEA,
    "flags" TEXT[],
    "number" INTEGER,
    "numberSource" TEXT,

    CONSTRAINT "Inscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."NotableTx" (
    "txid" TEXT NOT NULL,
    "blockHeight" INTEGER NOT NULL,
    "txIndex" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "totalOutSats" BIGINT NOT NULL,
    "inputs" INTEGER NOT NULL,
    "outputs" INTEGER NOT NULL,
    "topOutputs" JSONB NOT NULL,
    "time" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotableTx_pkey" PRIMARY KEY ("txid")
);

-- CreateTable
CREATE TABLE "public"."NetworkSnapshot" (
    "id" BIGSERIAL NOT NULL,
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tipHeight" INTEGER,
    "fastestFee" DOUBLE PRECISION,
    "halfHourFee" DOUBLE PRECISION,
    "hourFee" DOUBLE PRECISION,
    "economyFee" DOUBLE PRECISION,
    "minimumFee" DOUBLE PRECISION,
    "mempoolCount" INTEGER,
    "mempoolVsize" BIGINT,
    "mempoolFeeSats" BIGINT,
    "hashrate" DOUBLE PRECISION,
    "difficulty" DOUBLE PRECISION,
    "retargetPct" DOUBLE PRECISION,
    "retargetEta" TIMESTAMP(3),
    "retargetHeight" INTEGER,
    "source" TEXT NOT NULL,

    CONSTRAINT "NetworkSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DetectedEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "status" "public"."EventStatus" NOT NULL DEFAULT 'DETECTED',
    "blockHeight" INTEGER,
    "headline" TEXT NOT NULL,
    "facts" JSONB NOT NULL,
    "interpretation" TEXT,
    "evidence" JSONB NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "DetectedEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Observation" (
    "id" TEXT NOT NULL,
    "eventId" TEXT,
    "type" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "interpretation" TEXT,
    "facts" JSONB NOT NULL,
    "evidence" JSONB NOT NULL,
    "blockHeight" INTEGER,
    "generatedBy" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Observation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Post" (
    "id" TEXT NOT NULL,
    "observationId" TEXT,
    "text" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "status" "public"."PostStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "channel" TEXT NOT NULL DEFAULT 'x',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "externalId" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AgentState" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pausedReason" TEXT,
    "blockPollMs" INTEGER NOT NULL DEFAULT 30000,
    "networkPollMs" INTEGER NOT NULL DEFAULT 60000,
    "analysisPollMs" INTEGER NOT NULL DEFAULT 15000,
    "publishPollMs" INTEGER NOT NULL DEFAULT 60000,
    "treasuryPollMs" INTEGER NOT NULL DEFAULT 120000,
    "observationMinScore" INTEGER NOT NULL DEFAULT 55,
    "postMinScore" INTEGER NOT NULL DEFAULT 65,
    "autoPublish" BOOLEAN NOT NULL DEFAULT false,
    "minPostIntervalMin" INTEGER NOT NULL DEFAULT 60,
    "maxPostsPerDay" INTEGER NOT NULL DEFAULT 8,
    "useLlmWriter" BOOLEAN NOT NULL DEFAULT true,
    "detectorConfig" JSONB NOT NULL DEFAULT '{}',
    "lastHeartbeat" TIMESTAMP(3),
    "workerId" TEXT,
    "workerStartedAt" TIMESTAMP(3),
    "currentActivity" TEXT,
    "indexedHeight" INTEGER,
    "tipHeight" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AgentLog" (
    "id" BIGSERIAL NOT NULL,
    "level" TEXT NOT NULL,
    "component" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Job" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "status" "public"."JobStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dedupeKey" TEXT,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "lastError" TEXT,
    "result" JSONB,
    "createdBy" TEXT NOT NULL DEFAULT 'agent',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TreasuryWallet" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'TREASURY',
    "signerManaged" BOOLEAN NOT NULL DEFAULT false,
    "balanceSats" BIGINT,
    "balanceAt" TIMESTAMP(3),
    "runeBalances" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreasuryWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TreasuryTx" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "txid" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "amountSats" BIGINT NOT NULL,
    "feeSats" BIGINT,
    "blockHeight" INTEGER,
    "time" TIMESTAMP(3),
    "confirmed" BOOLEAN NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'UNCLASSIFIED',
    "proposalId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreasuryTx_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RevenueSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "address" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NOT_INTEGRATED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevenueSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TreasuryPolicy" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "maxPerTxSats" BIGINT NOT NULL DEFAULT 1000000,
    "dailyLimitSats" BIGINT NOT NULL DEFAULT 2000000,
    "monthlyLimitSats" BIGINT NOT NULL DEFAULT 10000000,
    "minReserveSats" BIGINT NOT NULL DEFAULT 5000000,
    "approvalThresholdSats" BIGINT NOT NULL DEFAULT 250000,
    "requiredApprovals" INTEGER NOT NULL DEFAULT 1,
    "allowedActions" TEXT[] DEFAULT ARRAY['BTC_TRANSFER', 'HOLDER_REWARD', 'RUNE_BURN']::TEXT[],
    "alwaysApprove" TEXT[] DEFAULT ARRAY['RUNE_BURN', 'ORDINAL_PURCHASE', 'BUYBACK', 'HASHRATE_RENTAL']::TEXT[],
    "maxFeeRate" INTEGER NOT NULL DEFAULT 100,
    "emergencyPaused" BOOLEAN NOT NULL DEFAULT false,
    "destinationAllowlist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TreasuryPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TreasuryProposal" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "amountSats" BIGINT NOT NULL,
    "destination" TEXT,
    "feeRate" INTEGER NOT NULL,
    "params" JSONB NOT NULL DEFAULT '{}',
    "rationale" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "status" "public"."ProposalStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "policyResult" JSONB,
    "simulation" JSONB,
    "createdBy" TEXT NOT NULL,
    "executedTxid" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "executedAt" TIMESTAMP(3),

    CONSTRAINT "TreasuryProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TreasuryApproval" (
    "id" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreasuryApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Admin" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Admin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AdminSession" (
    "tokenHash" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,

    CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "public"."AuditLog" (
    "id" BIGSERIAL NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "data" JSONB,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "public"."ChatThread" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ChatMessage" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "toolCalls" JSONB NOT NULL DEFAULT '[]',
    "model" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Block_hash_key" ON "public"."Block"("hash");

-- CreateIndex
CREATE INDEX "Block_time_idx" ON "public"."Block"("time");

-- CreateIndex
CREATE UNIQUE INDEX "Rune_name_key" ON "public"."Rune"("name");

-- CreateIndex
CREATE INDEX "Rune_etchingHeight_idx" ON "public"."Rune"("etchingHeight");

-- CreateIndex
CREATE INDEX "Rune_lastActivityHeight_idx" ON "public"."Rune"("lastActivityHeight");

-- CreateIndex
CREATE INDEX "Rune_spacedName_idx" ON "public"."Rune"("spacedName");

-- CreateIndex
CREATE INDEX "RuneEvent_runeId_blockHeight_idx" ON "public"."RuneEvent"("runeId", "blockHeight");

-- CreateIndex
CREATE INDEX "RuneEvent_blockHeight_idx" ON "public"."RuneEvent"("blockHeight");

-- CreateIndex
CREATE INDEX "RuneEvent_kind_blockHeight_idx" ON "public"."RuneEvent"("kind", "blockHeight");

-- CreateIndex
CREATE UNIQUE INDEX "RuneEvent_txid_seq_key" ON "public"."RuneEvent"("txid", "seq");

-- CreateIndex
CREATE INDEX "RuneBlockStat_blockHeight_idx" ON "public"."RuneBlockStat"("blockHeight");

-- CreateIndex
CREATE INDEX "Inscription_blockHeight_idx" ON "public"."Inscription"("blockHeight");

-- CreateIndex
CREATE INDEX "Inscription_contentType_idx" ON "public"."Inscription"("contentType");

-- CreateIndex
CREATE INDEX "Inscription_protocol_protocolOp_idx" ON "public"."Inscription"("protocol", "protocolOp");

-- CreateIndex
CREATE INDEX "Inscription_number_idx" ON "public"."Inscription"("number");

-- CreateIndex
CREATE INDEX "NotableTx_blockHeight_idx" ON "public"."NotableTx"("blockHeight");

-- CreateIndex
CREATE INDEX "NotableTx_totalOutSats_idx" ON "public"."NotableTx"("totalOutSats");

-- CreateIndex
CREATE INDEX "NetworkSnapshot_takenAt_idx" ON "public"."NetworkSnapshot"("takenAt");

-- CreateIndex
CREATE UNIQUE INDEX "DetectedEvent_subjectKey_key" ON "public"."DetectedEvent"("subjectKey");

-- CreateIndex
CREATE INDEX "DetectedEvent_status_createdAt_idx" ON "public"."DetectedEvent"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DetectedEvent_createdAt_idx" ON "public"."DetectedEvent"("createdAt");

-- CreateIndex
CREATE INDEX "DetectedEvent_type_idx" ON "public"."DetectedEvent"("type");

-- CreateIndex
CREATE UNIQUE INDEX "Observation_eventId_key" ON "public"."Observation"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "Observation_contentHash_key" ON "public"."Observation"("contentHash");

-- CreateIndex
CREATE INDEX "Observation_createdAt_idx" ON "public"."Observation"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Post_contentHash_key" ON "public"."Post"("contentHash");

-- CreateIndex
CREATE INDEX "Post_status_createdAt_idx" ON "public"."Post"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AgentLog_createdAt_idx" ON "public"."AgentLog"("createdAt");

-- CreateIndex
CREATE INDEX "AgentLog_component_createdAt_idx" ON "public"."AgentLog"("component", "createdAt");

-- CreateIndex
CREATE INDEX "AgentLog_level_createdAt_idx" ON "public"."AgentLog"("level", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Job_dedupeKey_key" ON "public"."Job"("dedupeKey");

-- CreateIndex
CREATE INDEX "Job_status_runAfter_idx" ON "public"."Job"("status", "runAfter");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryWallet_address_key" ON "public"."TreasuryWallet"("address");

-- CreateIndex
CREATE INDEX "TreasuryTx_time_idx" ON "public"."TreasuryTx"("time");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryTx_walletId_txid_key" ON "public"."TreasuryTx"("walletId", "txid");

-- CreateIndex
CREATE INDEX "TreasuryProposal_status_createdAt_idx" ON "public"."TreasuryProposal"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TreasuryApproval_proposalId_adminId_key" ON "public"."TreasuryApproval"("proposalId", "adminId");

-- CreateIndex
CREATE UNIQUE INDEX "Admin_username_key" ON "public"."Admin"("username");

-- CreateIndex
CREATE INDEX "AdminSession_adminId_idx" ON "public"."AdminSession"("adminId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "public"."AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "public"."AuditLog"("action");

-- CreateIndex
CREATE INDEX "ChatThread_clientKey_updatedAt_idx" ON "public"."ChatThread"("clientKey", "updatedAt");

-- CreateIndex
CREATE INDEX "ChatMessage_threadId_createdAt_idx" ON "public"."ChatMessage"("threadId", "createdAt");

-- AddForeignKey
ALTER TABLE "public"."RuneEvent" ADD CONSTRAINT "RuneEvent_runeId_fkey" FOREIGN KEY ("runeId") REFERENCES "public"."Rune"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RuneBlockStat" ADD CONSTRAINT "RuneBlockStat_runeId_fkey" FOREIGN KEY ("runeId") REFERENCES "public"."Rune"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Observation" ADD CONSTRAINT "Observation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."DetectedEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Post" ADD CONSTRAINT "Post_observationId_fkey" FOREIGN KEY ("observationId") REFERENCES "public"."Observation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TreasuryTx" ADD CONSTRAINT "TreasuryTx_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "public"."TreasuryWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TreasuryApproval" ADD CONSTRAINT "TreasuryApproval_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "public"."TreasuryProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AdminSession" ADD CONSTRAINT "AdminSession_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "public"."Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ChatMessage" ADD CONSTRAINT "ChatMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "public"."ChatThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;
