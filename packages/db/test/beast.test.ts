import { afterAll, beforeAll, expect, it } from "vitest";
import { openBeastHeights, prisma, scoreBeastGuesses } from "../src";

const H = 1_000; // far below any real guess
const clean = () => prisma.beastPlayer.deleteMany({ where: { tokenHash: { startsWith: "test-" } } });
beforeAll(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

it("scores each guess exactly once, even when run concurrently, and tracks streaks", async () => {
  const [a, b] = await Promise.all(["test-a", "test-b"].map((tokenHash) => prisma.beastPlayer.create({ data: { tokenHash } })));
  await prisma.beastGuess.createMany({
    data: [
      { playerId: a!.id, height: H, mood: "feast" },
      { playerId: b!.id, height: H, mood: "graze" },
      { playerId: a!.id, height: H + 1, mood: "famine" },
      { playerId: a!.id, height: H + 2, mood: "feast" },
    ],
  });
  expect(await openBeastHeights(prisma, H + 1)).toEqual([H, H + 1]);

  await Promise.all(Array.from({ length: 8 }, () => scoreBeastGuesses(prisma, H, "feast")));
  await scoreBeastGuesses(prisma, H + 1, "famine");
  const get = (id: number) => prisma.beastPlayer.findUniqueOrThrow({ where: { id } });
  expect(await get(a!.id)).toMatchObject({ streak: 2, best: 2, right: 2, total: 2 });
  expect(await get(b!.id)).toMatchObject({ streak: 0, best: 0, right: 0, total: 1 });

  await scoreBeastGuesses(prisma, H + 2, "frenzy");
  expect(await get(a!.id)).toMatchObject({ streak: 0, best: 2, right: 2, total: 3 });
});
