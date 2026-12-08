-- CreateEnum
CREATE TYPE "public"."DnaChannelKind" AS ENUM ('WEBHOOK', 'TELEGRAM', 'EMAIL');

-- CreateEnum
CREATE TYPE "public"."DnaDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "public"."DnaChannel" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "kind" "public"."DnaChannelKind" NOT NULL,
    "name" TEXT NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "secret" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "minSeverity" TEXT NOT NULL DEFAULT 'info',
    "kinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "verifiedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DnaChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaDelivery" (
    "id" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "status" "public"."DnaDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DnaDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DnaChannel_workspaceId_idx" ON "public"."DnaChannel"("workspaceId");

-- CreateIndex
CREATE INDEX "DnaDelivery_status_nextAttemptAt_idx" ON "public"."DnaDelivery"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "DnaDelivery_channelId_status_idx" ON "public"."DnaDelivery"("channelId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DnaDelivery_alertId_channelId_key" ON "public"."DnaDelivery"("alertId", "channelId");

-- AddForeignKey
ALTER TABLE "public"."DnaChannel" ADD CONSTRAINT "DnaChannel_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "public"."DnaWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DnaDelivery" ADD CONSTRAINT "DnaDelivery_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "public"."DnaAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DnaDelivery" ADD CONSTRAINT "DnaDelivery_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "public"."DnaChannel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
