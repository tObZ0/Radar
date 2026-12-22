import type { PrismaClient } from "@prisma/client";

/**
 * Scores every open guess for one block and updates streaks, in a single statement.
 * Safe to run concurrently or repeatedly: a guess is only ever scored once.
 */
export const scoreBeastGuesses = (db: PrismaClient, height: number, mood: string): Promise<number> =>
  db.$executeRaw`
    WITH scored AS (
      UPDATE "BeastGuess" SET "actual" = ${mood}
      WHERE "height" = ${height} AND "actual" IS NULL
      RETURNING "playerId", ("mood" = ${mood}) AS hit
    )
    UPDATE "BeastPlayer" p SET
      "streak" = CASE WHEN s.hit THEN p."streak" + 1 ELSE 0 END,
      "best" = GREATEST(p."best", CASE WHEN s.hit THEN p."streak" + 1 ELSE 0 END),
      "right" = p."right" + CASE WHEN s.hit THEN 1 ELSE 0 END,
      "total" = p."total" + 1
    FROM scored s WHERE p."id" = s."playerId"`;

/** Heights up to `tip` that still have open guesses, oldest first so streaks build in order. */
export const openBeastHeights = async (db: PrismaClient, tip: number): Promise<number[]> =>
  (await db.beastGuess.findMany({ where: { actual: null, height: { lte: tip } }, distinct: ["height"], select: { height: true }, orderBy: { height: "asc" } })).map((g) => g.height);
