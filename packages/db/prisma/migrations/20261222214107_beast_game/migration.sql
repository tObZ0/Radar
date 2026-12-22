-- CreateTable
CREATE TABLE "public"."BeastPlayer" (
    "id" SERIAL NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "best" INTEGER NOT NULL DEFAULT 0,
    "right" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "footprintHeight" INTEGER,
    "footprintMood" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BeastPlayer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."BeastGuess" (
    "id" SERIAL NOT NULL,
    "playerId" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "mood" TEXT NOT NULL,
    "actual" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BeastGuess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BeastPlayer_tokenHash_key" ON "public"."BeastPlayer"("tokenHash");

-- CreateIndex
CREATE INDEX "BeastPlayer_streak_right_idx" ON "public"."BeastPlayer"("streak" DESC, "right" DESC);

-- CreateIndex
CREATE INDEX "BeastPlayer_footprintHeight_idx" ON "public"."BeastPlayer"("footprintHeight");

-- CreateIndex
CREATE INDEX "BeastGuess_height_actual_idx" ON "public"."BeastGuess"("height", "actual");

-- CreateIndex
CREATE UNIQUE INDEX "BeastGuess_playerId_height_key" ON "public"."BeastGuess"("playerId", "height");

-- AddForeignKey
ALTER TABLE "public"."BeastGuess" ADD CONSTRAINT "BeastGuess_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "public"."BeastPlayer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
