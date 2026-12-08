-- AlterTable
ALTER TABLE "public"."DnaSubscription" ADD COLUMN     "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "providerEventAt" TIMESTAMP(3),
ADD COLUMN     "stripeCustomerId" TEXT,
ADD COLUMN     "stripeSubscriptionId" TEXT;

-- CreateTable
CREATE TABLE "public"."DnaBillingEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DnaBillingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DnaBillingEvent_processedAt_idx" ON "public"."DnaBillingEvent"("processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DnaSubscription_stripeCustomerId_key" ON "public"."DnaSubscription"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "DnaSubscription_stripeSubscriptionId_key" ON "public"."DnaSubscription"("stripeSubscriptionId");

