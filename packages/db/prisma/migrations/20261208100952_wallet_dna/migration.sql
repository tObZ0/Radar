-- CreateEnum
CREATE TYPE "public"."DnaPlan" AS ENUM ('FREE', 'PRO');

-- CreateEnum
CREATE TYPE "public"."DnaJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETE', 'FAILED');

-- CreateEnum
CREATE TYPE "public"."DnaDataMode" AS ENUM ('LIVE', 'DEMO');

-- CreateTable
CREATE TABLE "public"."DnaWorkspace" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "plan" "public"."DnaPlan" NOT NULL DEFAULT 'FREE',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DnaWorkspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaSubscription" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "plan" "public"."DnaPlan" NOT NULL DEFAULT 'FREE',
    "status" TEXT NOT NULL DEFAULT 'inactive',
    "provider" TEXT,
    "externalId" TEXT,
    "currentPeriodEnd" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DnaSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaUsage" (
    "workspaceId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "investigations" INTEGER NOT NULL DEFAULT 0,
    "aiReports" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DnaUsage_pkey" PRIMARY KEY ("workspaceId","day")
);

-- CreateTable
CREATE TABLE "public"."DnaRawHistory" (
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "coverage" JSONB NOT NULL,
    "txs" JSONB NOT NULL,
    "tokenTransfers" JSONB NOT NULL,
    "internalTransfers" JSONB NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DnaRawHistory_pkey" PRIMARY KEY ("chainId","address")
);

-- CreateTable
CREATE TABLE "public"."DnaAnalysis" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "status" "public"."DnaJobStatus" NOT NULL DEFAULT 'QUEUED',
    "stage" TEXT,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "detail" TEXT,
    "error" TEXT,
    "errorCode" TEXT,
    "dataMode" "public"."DnaDataMode" NOT NULL DEFAULT 'LIVE',
    "workspaceId" TEXT,
    "force" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "DnaAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaProfile" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "dataMode" "public"."DnaDataMode" NOT NULL,
    "engineVersion" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL,
    "totalTxs" INTEGER NOT NULL,
    "swaps" INTEGER NOT NULL,
    "tokensTraded" INTEGER NOT NULL,
    "closedPositions" INTEGER NOT NULL,
    "realizedPnlUsd" DOUBLE PRECISION,
    "winRate" DOUBLE PRECISION,
    "medianHoldSeconds" DOUBLE PRECISION,
    "earlyHits" INTEGER NOT NULL DEFAULT 0,
    "earlyEvaluated" INTEGER NOT NULL DEFAULT 0,
    "labels" TEXT[],
    "scoreProfitability" INTEGER,
    "scoreEarlyEntry" INTEGER,
    "scoreDiscipline" INTEGER,
    "scoreConsistency" INTEGER,
    "scoreAccumulation" INTEGER,
    "scoreActivity" INTEGER,
    "lastActiveAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3),
    "coverageComplete" BOOLEAN NOT NULL,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DnaProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaSnapshot" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "DnaSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaPriceCache" (
    "key" TEXT NOT NULL,
    "usd" DOUBLE PRECISION,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DnaPriceCache_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "public"."DnaSearch" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DnaSearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaWatch" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "label" TEXT,
    "note" TEXT,
    "thresholds" JSONB NOT NULL DEFAULT '{}',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastCheckedAt" TIMESTAMP(3),
    "lastSnapshot" JSONB,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DnaWatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaAlert" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "watchId" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "txHash" TEXT,
    "token" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "DnaAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaAiReport" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "profileGeneratedAt" TIMESTAMP(3) NOT NULL,
    "model" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DnaAiReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DnaWorkspace_tokenHash_key" ON "public"."DnaWorkspace"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "DnaSubscription_workspaceId_key" ON "public"."DnaSubscription"("workspaceId");

-- CreateIndex
CREATE INDEX "DnaAnalysis_chainId_address_createdAt_idx" ON "public"."DnaAnalysis"("chainId", "address", "createdAt");

-- CreateIndex
CREATE INDEX "DnaAnalysis_status_createdAt_idx" ON "public"."DnaAnalysis"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DnaProfile_dataMode_scoreEarlyEntry_idx" ON "public"."DnaProfile"("dataMode", "scoreEarlyEntry");

-- CreateIndex
CREATE INDEX "DnaProfile_generatedAt_idx" ON "public"."DnaProfile"("generatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DnaProfile_chainId_address_key" ON "public"."DnaProfile"("chainId", "address");

-- CreateIndex
CREATE INDEX "DnaSnapshot_chainId_address_createdAt_idx" ON "public"."DnaSnapshot"("chainId", "address", "createdAt");

-- CreateIndex
CREATE INDEX "DnaPriceCache_createdAt_idx" ON "public"."DnaPriceCache"("createdAt");

-- CreateIndex
CREATE INDEX "DnaSearch_workspaceId_createdAt_idx" ON "public"."DnaSearch"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "DnaWatch_enabled_lastCheckedAt_idx" ON "public"."DnaWatch"("enabled", "lastCheckedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DnaWatch_workspaceId_chainId_address_key" ON "public"."DnaWatch"("workspaceId", "chainId", "address");

-- CreateIndex
CREATE INDEX "DnaAlert_workspaceId_createdAt_idx" ON "public"."DnaAlert"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DnaAlert_watchId_dedupeKey_key" ON "public"."DnaAlert"("watchId", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "DnaAiReport_chainId_address_profileGeneratedAt_key" ON "public"."DnaAiReport"("chainId", "address", "profileGeneratedAt");

-- AddForeignKey
ALTER TABLE "public"."DnaSubscription" ADD CONSTRAINT "DnaSubscription_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "public"."DnaWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DnaUsage" ADD CONSTRAINT "DnaUsage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "public"."DnaWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DnaSearch" ADD CONSTRAINT "DnaSearch_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "public"."DnaWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DnaWatch" ADD CONSTRAINT "DnaWatch_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "public"."DnaWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DnaAlert" ADD CONSTRAINT "DnaAlert_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "public"."DnaWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DnaAlert" ADD CONSTRAINT "DnaAlert_watchId_fkey" FOREIGN KEY ("watchId") REFERENCES "public"."DnaWatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
