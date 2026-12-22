import { expect, test, type Page } from "@playwright/test";

const LIVE = process.env.LIVE_RPC === "1";
const step = (height: number, mood: string) => ({ height, id: `${height}`, prev: `${height - 1}`, timestamp: Math.floor(Date.now() / 1000) - 60, txs: 3000, fees: 2_000_000, mood, gap: 600, ratio: 1.5 });
const noCalls = { feast: 0, graze: 0, famine: 0, frenzy: 0 };
const emptyGame = { me: null, crowd: { height: 900_001, counts: noCalls }, board: [], footprints: { total: 0, recent: {} } };

async function serve(page: Page, moods: string[], game: object = {}) {
  for (const url of ["**/api/beast", "**/api/beast/game"]) await page.unroute(url);
  await page.route("**/api/beast", (r) => r.fulfill({ json: { ok: true, data: { armour: 2, steps: moods.map((m, i) => step(900_000 + i, m)) } } }));
  await page.route("**/api/beast/game", (r) => r.fulfill({ json: { ok: true, data: { ...emptyGame, ...game } } }));
}

test("beast: two visitors share one game on live blocks", async ({ browser }) => {
  test.skip(!LIVE, "needs mempool.space");
  const [a, b] = await Promise.all([1, 2].map(async () => (await browser.newContext()).newPage()));
  await a!.goto("/beast");
  const calls = async (p: Page) => Number(/(\d+) call/.exec((await p.getByRole("button", { name: /^Feast/ }).textContent()) ?? "")?.[1] ?? 0);
  await expect(a!.getByRole("button", { name: /^Feast/ })).toBeEnabled();
  const before = await calls(a!);
  await a!.getByRole("button", { name: /^Feast/ }).click();
  await expect(a!.getByTestId("guess-status")).toContainText("You called feast");
  await a!.getByRole("button", { name: /^Step in at/ }).click();
  await expect(a!.getByTestId("footprint")).toContainText("You joined at block");

  await b!.goto("/beast");
  await expect.poll(() => calls(b!)).toBeGreaterThan(before);
  await expect(b!.getByText(/stepped in so far/)).toBeVisible();
  await expect(b!.getByRole("button", { name: /^Feast/ })).toBeEnabled();

  // It is remembered, and the server refuses second calls, second footprints and wrong blocks.
  await a!.reload();
  await expect(a!.getByTestId("guess-status")).toContainText("You called feast");
  const { crowd } = (await (await a!.request.get("/api/beast/game")).json()).data;
  expect((await a!.request.post("/api/beast/guess", { data: { height: crowd.height, mood: "graze" } })).status()).toBe(409);
  expect((await a!.request.post("/api/beast/guess", { data: { height: crowd.height - 1, mood: "graze" } })).status()).toBe(409);
  expect((await a!.request.post("/api/beast/guess", { data: { height: crowd.height, mood: "nap" } })).status()).toBe(400);
  expect((await a!.request.post("/api/beast/footprint")).status()).toBe(409);
});

test("beast: shows results, the board and whose footprints are where", async ({ page }) => {
  const me = { id: 7, streak: 2, best: 4, right: 5, total: 9, guess: null, last: { height: 900_001, guess: "feast", actual: "feast" }, footprint: { height: 900_000, mood: "graze" } };
  await serve(page, ["graze", "feast"], { me, board: [{ id: 7, streak: 2, right: 5, total: 9 }], footprints: { total: 3, recent: { 900000: 3 } } });
  await page.goto("/beast");
  await expect(page.getByTestId("guess-status")).toContainText("You called it");
  await expect(page.getByText("Streak 2 · Best 4 · 5 of 9 right")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "(you)" })).toContainText("2 in a row");
  await expect(page.getByTestId("footprint")).toContainText("1 step since");
  const image = page.waitForEvent("download");
  await page.getByRole("button", { name: "Share your footprint" }).click();
  expect((await image).suggestedFilename()).toBe("footprint-900000.png");
  await page.getByRole("button", { name: /, your footprint$/ }).click();
  await expect(page.getByTestId("step")).toContainText("3 people stepped in here");
});

test("beast: a refused guess explains itself", async ({ page }) => {
  await serve(page, ["graze"]);
  await page.route("**/api/beast/guess", (r) => r.fulfill({ status: 409, json: { ok: false, error: { code: "TOO_LATE", message: "That block has already arrived. Call the next one." } } }));
  await page.goto("/beast");
  await page.getByRole("button", { name: /^Feast/ }).click();
  await expect(page.getByTestId("guess-status")).toContainText("already arrived");
  await expect(page.getByRole("button", { name: /^Feast/ })).toBeEnabled();
});

test("beast: keeps walking when the game is down, and recovers when block data is", async ({ page }) => {
  await serve(page, ["graze"]);
  await page.unroute("**/api/beast/game");
  await page.route("**/api/beast/game", (r) => r.fulfill({ status: 500, json: { ok: false, error: { code: "INTERNAL", message: "x" } } }));
  await page.goto("/beast");
  await expect(page.getByText("The guessing game is resting")).toBeVisible();
  await expect(page.getByTestId("steps")).toHaveText("60,000");

  await page.unroute("**/api/beast");
  await page.route("**/api/beast", (r) => r.fulfill({ status: 502, json: { ok: false, error: { code: "PROVIDER_ERROR", message: "down" } } }));
  await page.reload();
  await expect(page.getByRole("button", { name: "Look again" })).toBeVisible();
  await serve(page, ["graze"]);
  await page.getByRole("button", { name: "Look again" }).click();
  await expect(page.getByTestId("steps")).toHaveText("60,000");
});

test("beast: reacts when a block lands while watching", async ({ page }) => {
  await serve(page, ["graze"]);
  await page.goto("/beast");
  await expect(page.getByTestId("now")).toContainText("is grazing");
  await serve(page, ["graze", "frenzy"]);
  await expect(page.getByTestId("now")).toContainText("Stomp! Block 900,001: frenzy.");
  await expect(page.getByTestId("now")).toContainText("is in a frenzy");
});
