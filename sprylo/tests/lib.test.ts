import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { exploreHref, parseTokenQuery } from "@/lib/query";
import { spritePng } from "@/lib/server/avatar";
import { imageToSprite } from "@/lib/server/pixelate";
import { numberPlaceholders } from "@/lib/server/db";
import { scriptedAgent, scriptedHost } from "@/lib/server/scripted";
import { EXAMPLES } from "@/lib/server/seed";
import { generateSprite } from "@/lib/sprite-gen";
import { TEMPLATES } from "@/lib/sprites";
import type { Launch, Sprite, Token } from "@/lib/types";
import { addressSchema, editSchema, messageSchema, tidyLaunch } from "@/lib/validate";

function checkSprite(s: Sprite) {
  expect(s.rows.every((r) => r.length === s.rows.length)).toBe(true);
  for (const c of s.rows.join("")) if (c !== ".") expect(s.palette[c.charCodeAt(0) - 97]).toMatch(/^#[0-9A-F]{6}$/i);
}

describe("sprites", () => {
  it("has valid templates", () => Object.values(TEMPLATES).forEach(checkSprite));
  it("is deterministic, changes per variant, and is always valid", () => {
    for (let i = 0; i < 300; i++) {
      const input = { name: `Thing ${i}`, description: ["", "a frog wizard", "a noble dog", "a teacup"][i % 4], variant: i % 5 };
      const sprite = generateSprite(input);
      checkSprite(sprite);
      expect(generateSprite(input)).toEqual(sprite);
      expect(generateSprite({ ...input, variant: input.variant + 1 })).not.toEqual(sprite);
    }
  });
  it("renders a square PNG", async () => {
    const meta = await sharp(await spritePng(TEMPLATES.frog)).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(meta.height);
    expect(meta.width).toBeGreaterThan(900);
  });
  it.each([["transparent", 0], ["opaque", 1]])("pixelates a picture with a %s backdrop", async (_n, alpha) => {
    const art = Buffer.from('<svg width="600" height="600"><circle cx="300" cy="300" r="200" fill="#5FD068" stroke="#10261A" stroke-width="30"/><rect x="220" y="240" width="40" height="40" fill="#10261A"/></svg>');
    const png = await sharp({ create: { width: 1024, height: 1024, channels: 4, background: { r: 250, g: 240, b: 220, alpha } } }).composite([{ input: art }]).png().toBuffer();
    const sprite = await imageToSprite(png);
    checkSprite(sprite);
    expect(sprite.rows).toHaveLength(32);
    expect(sprite.rows[0][0]).toBe(".");
    expect(sprite.rows[16][16]).not.toBe(".");
  });
  it("rejects an empty picture", async () => {
    const png = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    await expect(imageToSprite(png)).rejects.toThrow();
  });
});

describe("validation", () => {
  it("limits messages and strips invisible characters", () => {
    expect(messageSchema.safeParse("   ").success).toBe(false);
    expect(messageSchema.safeParse("x".repeat(501)).success).toBe(false);
    expect(messageSchema.parse(" hi\u202E\u0000 ")).toBe("hi");
  });
  it("checks addresses", () => {
    expect(addressSchema.safeParse("0x123").success).toBe(false);
    expect(addressSchema.safeParse(`0x${"a".repeat(40)}`).success).toBe(true);
  });
  it("normalizes tickers and rejects bad ones", () => {
    const ok = { name: "A", ticker: "$pond", story: "s", personality: "p", traits: ["x"], category: "food" };
    expect(editSchema.parse(ok).ticker).toBe("POND");
    expect(editSchema.safeParse({ ...ok, ticker: "no way" }).success).toBe(false);
    for (const name of ["Mochi.exe", "Two  Spaces", "Café"]) expect(editSchema.safeParse({ ...ok, name }).success).toBe(false);
    expect(editSchema.safeParse({ ...ok, category: "nope" }).success).toBe(false);
  });
  it("clamps model output", () => {
    const l = tidyLaunch({ ...EXAMPLES[0], name: "N".repeat(80), ticker: "$too long ticker", story: "word ".repeat(400), traits: ["a", "a", "b", "c", "d", "e"] })!;
    expect(l.name).toHaveLength(32);
    expect(l.ticker).toBe("TOOLONGTIC");
    expect(l.story.length).toBeLessThanOrEqual(256);
    expect(tidyLaunch({ ...EXAMPLES[0], name: "Café  Bot’s #1!" })!.name).toBe("Cafe Bots 1");
    expect(l.traits).toEqual(["a", "b", "c", "d"]);
    expect(tidyLaunch({ ...EXAMPLES[0], name: " " })).toBeNull();
  });
  it("keeps every example inside the limits", () => {
    for (const { slug: _s, template: _t, featured: _f, ...copy } of EXAMPLES) expect(tidyLaunch(copy)).toEqual({ ...copy, name: copy.name.replace(".", "") });
  });
});

describe("explore query", () => {
  it("falls back on bad input and round-trips", () => {
    expect(parseTokenQuery({ filter: "x", sort: "y", limit: "-4" })).toEqual({ q: "", filter: "all", sort: "newest", limit: 24 });
    const query = { q: "pond & co", filter: "food", sort: "name", limit: 48 } as const;
    expect(parseTokenQuery(Object.fromEntries(new URL(exploreHref(query), "http://x").searchParams))).toEqual(query);
  });
  it("numbers Postgres placeholders", () => expect(numberPlaceholders("a = ? AND b = ?")).toBe("a = $1 AND b = $2"));
});

describe("scripted fallback", () => {
  const say = (content: string) => ({ id: "1", role: "user" as const, content });
  it("asks, drafts and edits", () => {
    expect(scriptedHost([], null, "hello").launch).toBeNull();
    expect(scriptedHost([], null, "a frog wizard who casts spells on the chart").quickReplies).toHaveLength(3);
    const made = scriptedHost([say("a frog wizard who casts spells on the chart")], null, "Silly and chaotic");
    expect(made.launch).toMatchObject({ name: "Frog Wizard", category: "animals", traits: ["Silly", "Chaotic", "Playful"] });
    const launch: Launch = { ...made.launch!, sprite: TEMPLATES.frog, avatarSource: "sprite" };
    expect(scriptedHost([], launch, "Make the name shorter").launch).toMatchObject({ name: "Wizard", ticker: launch.ticker });
    expect(scriptedHost([], launch, "Make the story funnier").launch!.story.length).toBeGreaterThan(launch.story.length);
    expect(scriptedHost([], launch, "Try a different avatar").redraw).toBe(true);
    expect(scriptedHost([], launch, "call it Sir Hops").launch!.name).toBe("Sir Hops");
  });
  it.each(["a", "???", "i want to make a token", "😀😀", "日本の猫"])("survives the odd idea %s", (idea) => {
    const { launch } = scriptedHost([say(idea)], null, "Surprise me");
    if (launch) { expect(launch.name.length).toBeGreaterThan(0); expect(launch.ticker).toMatch(/^[A-Z0-9]{2,10}$/); }
  });
  it("never gives financial advice", () => {
    const token = { ...EXAMPLES[1], id: "x", isExample: true } as unknown as Token;
    expect(scriptedAgent(token, [], "should I buy?")).toMatch(/not a financial advisor/);
  });
});
