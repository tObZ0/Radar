-- CreateTable
CREATE TABLE "public"."DnaAccount" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastLoginAt" TIMESTAMP(3),

    CONSTRAINT "DnaAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaSession" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DnaSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DnaLoginToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "requestedWorkspaceId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DnaLoginToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DnaAccount_email_key" ON "public"."DnaAccount"("email");

-- CreateIndex
CREATE UNIQUE INDEX "DnaAccount_workspaceId_key" ON "public"."DnaAccount"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "DnaSession_tokenHash_key" ON "public"."DnaSession"("tokenHash");

-- CreateIndex
CREATE INDEX "DnaSession_workspaceId_idx" ON "public"."DnaSession"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "DnaLoginToken_tokenHash_key" ON "public"."DnaLoginToken"("tokenHash");

-- CreateIndex
CREATE INDEX "DnaLoginToken_email_createdAt_idx" ON "public"."DnaLoginToken"("email", "createdAt");

-- CreateIndex
CREATE INDEX "DnaLoginToken_expiresAt_idx" ON "public"."DnaLoginToken"("expiresAt");

-- AddForeignKey
ALTER TABLE "public"."DnaAccount" ADD CONSTRAINT "DnaAccount_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "public"."DnaWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DnaSession" ADD CONSTRAINT "DnaSession_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "public"."DnaWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
