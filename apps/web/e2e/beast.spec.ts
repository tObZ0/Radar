import { expect, test, type Page } from "@playwright/test";

const step = (height: number, mood: string) => ({ height, id: `${height}`, prev: `${height - 1}`, timestamp: height * 600, txs: 3000, fees: 2_000_000, mood, gap: 600, ratio: 1.5 });
const serve = async (page: Page, moods: string[]) => {
  await page.unroute("**/api/beast");
  await page.route("**/api/beast", (r) => r.fulfill({ json: { ok: true, data: { armour: 2, steps: moods.map((m, i) => step(900_000 + i, m)) } } }));
};

test("beast: a right guess builds a streak, a wrong one resets it, and both survive a reload", async ({ page }) => {
  await serve(page, ["graze", "famine"]);
  await page.goto("/beast");
  await expect(page.getByTestId("steps")).toHaveText("60,001");
  await page.getByRole("button", { name: /^Feast/ }).click();
  await expect(page.getByTestId("guess-status")).toContainText("block 900,002");
  await expect(page.getByRole("button", { name: /^Frenzy/ })).toBeDisabled();

  await serve(page, ["graze", "famine", "feast"]);
  await page.reload();
  await expect(page.getByTestId("guess-status")).toContainText("You called it");
  await expect(page.getByText("Streak 1 · Best 1 · 1 of 1 right")).toBeVisible();
  await page.getByRole("button", { name: /^Graze/ }).click();

  await serve(page, ["graze", "famine", "feast", "frenzy"]);
  await page.reload();
  await expect(page.getByText("Streak 0 · Best 1 · 1 of 2 right")).toBeVisible();
});

test("beast: footprint is kept and shown on the trail", async ({ page }) => {
  await serve(page, ["graze", "famine"]);
  await page.goto("/beast");
  await page.getByRole("button", { name: "Step in at block 900,001" }).click();
  await serve(page, ["graze", "famine", "feast"]);
  await page.reload();
  await expect(page.getByTestId("footprint")).toContainText("900,001");
  await expect(page.getByTestId("footprint")).toContainText("1 step since");
  const image = page.waitForEvent("download");
  await page.getByRole("button", { name: "Share your footprint" }).click();
  expect((await image).suggestedFilename()).toBe("footprint-900001.png");
  await page.getByRole("button", { name: /, your footprint$/ }).click();
  await expect(page.getByTestId("step")).toContainText("Block 900,001: Famine");
});

test("beast: says so when block data is unavailable, and recovers", async ({ page }) => {
  await page.route("**/api/beast", (r) => r.fulfill({ status: 502, json: { ok: false, error: { code: "PROVIDER_ERROR", message: "down" } } }));
  await page.goto("/beast");
  await expect(page.getByRole("button", { name: "Look again" })).toBeVisible({ timeout: 30_000 });
  await serve(page, ["graze"]);
  await page.getByRole("button", { name: "Look again" }).click();
  await expect(page.getByTestId("steps")).toHaveText("60,000");
});

test("beast: a guess whose block left the trail is still settled", async ({ page }) => {
  await serve(page, ["graze", "famine"]);
  await page.goto("/beast");
  await page.getByRole("button", { name: /^Feast/ }).click();
  await page.unroute("**/api/beast");
  await page.route("**/api/beast", (r) => r.fulfill({ json: { ok: true, data: { armour: 0, steps: [step(900_500, "graze")] } } }));
  await page.route("**/api/beast/900002", (r) => r.fulfill({ json: { ok: true, data: step(900_002, "feast") } }));
  await page.reload();
  await expect(page.getByText("Streak 1 · Best 1 · 1 of 1 right")).toBeVisible();
});

test("beast: reacts when a block lands while watching", async ({ page }) => {
  await serve(page, ["graze"]);
  await page.goto("/beast");
  await expect(page.getByTestId("now")).toContainText("is grazing");
  await serve(page, ["graze", "frenzy"]);
  await expect(page.getByTestId("now")).toContainText("Stomp! Block 900,001 is a frenzy.", { timeout: 30_000 });
  await expect(page.getByTestId("now")).toContainText("is in a frenzy", { timeout: 15_000 });
});
