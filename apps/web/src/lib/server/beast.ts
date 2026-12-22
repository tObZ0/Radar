import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { Prisma, openBeastHeights, prisma, scoreBeastGuesses, type BeastPlayer } from "@radar/db";
import { BASELINE, GUESS_MEMORY, MOODS, TRAIL, live, type Game, type Me, type Mood, type Step } from "@/lib/beast/life";
import { HttpError } from "./api";
import { latestBlocks, pastBlocks, tipHeight } from "./bitcoin";
import { cached } from "./cache";

const COOKIE = "beast_walker";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export const beastLife = async () => live(await latestBlocks(BASELINE + TRAIL));

async function currentPlayer(): Promise<BeastPlayer | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? prisma.beastPlayer.findUnique({ where: { tokenHash: hash(token) } }) : null;
}

/** Visitors only become players when they act, so just looking stores nothing. */
async function ensurePlayer(): Promise<BeastPlayer> {
  const existing = await currentPlayer();
  if (existing) return existing;
  const token = randomBytes(24).toString("base64url");
  const player = await prisma.beastPlayer.create({ data: { tokenHash: hash(token) } });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 86_400 });
  return player;
}

/** Scores guesses whose block has arrived. There is no worker: whoever looks next triggers it. */
async function scoreArrived(steps: Step[]) {
  const tip = steps.at(-1)!.height;
  const heights = await openBeastHeights(prisma, tip);
  if (!heights.length) return;
  await prisma.beastGuess.deleteMany({ where: { actual: null, height: { lte: tip - GUESS_MEMORY } } });
  for (const height of heights) {
    const recent = steps.find((s) => s.height === height);
    const past = recent ? null : await pastBlocks(height, BASELINE + 1, GUESS_MEMORY);
    const mood = recent?.mood ?? (past && live(past).steps[0]!.mood);
    if (mood) await scoreBeastGuesses(prisma, height, mood);
  }
}

const shared = () =>
  cached("beast-game", 4_000, async (): Promise<Omit<Game, "me">> => {
    const { steps } = await beastLife();
    await scoreArrived(steps);
    const next = steps.at(-1)!.height + 1;
    const [calls, board, total, recent] = await Promise.all([
      prisma.beastGuess.groupBy({ by: ["mood"], where: { height: next }, _count: true }),
      prisma.beastPlayer.findMany({ where: { streak: { gt: 0 } }, orderBy: [{ streak: "desc" }, { right: "desc" }, { id: "asc" }], take: 10, select: { id: true, streak: true, right: true, total: true } }),
      prisma.beastPlayer.count({ where: { footprintHeight: { not: null } } }),
      prisma.beastPlayer.groupBy({ by: ["footprintHeight"], where: { footprintHeight: { gte: steps[0]!.height } }, _count: true }),
    ]);
    const counts = Object.fromEntries(MOODS.map((m) => [m, calls.find((c) => c.mood === m)?._count ?? 0])) as Record<Mood, number>;
    return { crowd: { height: next, counts }, board, footprints: { total, recent: Object.fromEntries(recent.map((r) => [r.footprintHeight!, r._count])) } };
  });

async function describePlayer(p: BeastPlayer): Promise<Me> {
  const [open, last] = await Promise.all([
    prisma.beastGuess.findFirst({ where: { playerId: p.id, actual: null }, orderBy: { height: "desc" } }),
    prisma.beastGuess.findFirst({ where: { playerId: p.id, actual: { not: null } }, orderBy: { height: "desc" } }),
  ]);
  return {
    id: p.id,
    streak: p.streak,
    best: p.best,
    right: p.right,
    total: p.total,
    guess: open && { height: open.height, mood: open.mood as Mood },
    last: last && { height: last.height, guess: last.mood as Mood, actual: last.actual as Mood },
    footprint: p.footprintHeight === null ? null : { height: p.footprintHeight, mood: p.footprintMood as Mood },
  };
}

export async function getGame(): Promise<Game> {
  const community = await shared();
  // Read after scoring, so the visitor's own result is never behind the board.
  const player = await currentPlayer();
  return { ...community, me: player && (await describePlayer(player)) };
}

export async function placeGuess(height: number, mood: Mood): Promise<Me> {
  if (height !== (await tipHeight(2_000)) + 1) throw new HttpError(409, "TOO_LATE", "That block has already arrived. Call the next one.");
  const player = await ensurePlayer();
  try {
    await prisma.beastGuess.create({ data: { playerId: player.id, height, mood } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new HttpError(409, "DUPLICATE", "You already called this block.");
    throw e;
  }
  return describePlayer(player);
}

export async function leaveFootprint(): Promise<Me> {
  const now = (await beastLife()).steps.at(-1)!;
  const player = await ensurePlayer();
  const { count } = await prisma.beastPlayer.updateMany({ where: { id: player.id, footprintHeight: null }, data: { footprintHeight: now.height, footprintMood: now.mood } });
  if (!count) throw new HttpError(409, "DUPLICATE", "You already left your footprint.");
  return describePlayer({ ...player, footprintHeight: now.height, footprintMood: now.mood });
}
