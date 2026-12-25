import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "@/lib/sprites";
import { EXAMPLES } from "@/lib/server/seed";

// Set TEST_POSTGRES_URL to run the same tests on an empty Postgres database.
process.env.DATABASE_URL = process.env.TEST_POSTGRES_URL || `file:${mkdtempSync(path.join(tmpdir(), "sprylo-"))}/t.db`;
const repo = await import("@/lib/server/repo");
const { hit } = await import("@/lib/server/ratelimit");
const { openDb } = await import("@/lib/server/db");

const names = async (q: Parameters<typeof repo.listTokens>[0]) => (await repo.listTokens(q)).tokens.map((t) => t.name);
const { slug: _s, template: _t, ...copy } = EXAMPLES[1];
const launch = { ...copy, name: "Test Toad", ticker: "TOAD", sprite: TEMPLATES.frog, avatarSource: "sprite" as const };

describe("repository", () => {
  beforeAll(async () => { await openDb(); }); // Opening twice also proves migrations and seeding are repeatable.

  it("lists, searches, filters and sorts", async () => {
    expect(await names({})).toEqual(["Moonbrew", "Pond Wizard", "Lil Thruster", "Boo Bot", "Mochi.exe", "Sir Biscuit", "Tin Tutor"]);
    expect(await names({ q: "pOnD" })).toEqual(["Pond Wizard"]);
    expect(await names({ q: "$zoom" })).toEqual(["Lil Thruster"]);
    expect(await names({ q: "%" })).toEqual([]);
    expect(await names({ q: "'; DROP TABLE tokens; --" })).toEqual([]);
    expect(await names({ filter: "robots" })).toEqual(["Boo Bot", "Tin Tutor"]);
    expect(await names({ filter: "food" })).toEqual(["Moonbrew"]);
    expect(await names({ filter: "new" })).toHaveLength(4);
    expect((await names({ sort: "name" }))[0]).toBe("Boo Bot");
    expect(await names({ filter: "chatted" })).toEqual([]);
    expect((await repo.listTokens({ limit: 2 })).hasMore).toBe(true);
  });

  it("ranks by real chats and keeps threads private to a session", async () => {
    const [tutor, boo] = [(await repo.getToken("tin-tutor"))!, (await repo.getToken("boo-bot"))!];
    for (const [t, s] of [[tutor, "a"], [tutor, "b"], [boo, "a"]] as const) await repo.addExchange({ tokenId: t.id, sessionId: s }, s, `hi from ${s}`, "beep");
    expect(await names({ filter: "chatted" })).toEqual(["Tin Tutor", "Boo Bot"]);
    const thread = await repo.getMessages({ tokenId: tutor.id, sessionId: "a" });
    expect(thread.map((m) => m.content)).toEqual(["hi from a", "beep"]);
  });

  it("keeps drafts private, saves, publishes once and then locks", async () => {
    const draft = await repo.createDraft("a");
    expect(await repo.listDrafts("a")).toHaveLength(0);
    await repo.saveDraft(draft.id, "a", launch, 0);
    expect(await repo.getDraft(draft.id, "b")).toBeNull();
    expect(await repo.saveDraft(draft.id, "b", launch, 0)).toBeNull();
    const address = `0x${"Ab".repeat(20)}`;
    expect(await repo.publishDraft(draft.id, "a", launch, address)).toBe("test-toad");
    expect(await repo.publishDraft(draft.id, "a", launch, `0x${"cd".repeat(20)}`)).toBeNull();
    expect(await repo.addressTaken(address.toLowerCase())).toBe(true);
    expect((await names({}))[0]).toBe("Test Toad");
    expect(await repo.saveDraft(draft.id, "a", launch, 1)).toBeNull();
    expect(await repo.deleteDraft(draft.id, "a")).toBe(false);
    const twin = await repo.createDraft("a");
    expect(await repo.publishDraft(twin.id, "a", launch, address)).toBeNull();
    expect(await repo.publishDraft(twin.id, "a", launch, `0x${"cd".repeat(20)}`)).toBe("test-toad-cdcdcd");
  });

  it("counts requests per window", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => hit("k", 1000, 5000)));
    expect(results.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(await hit("k", 1000, 6000)).toBe(1);
  });
});
