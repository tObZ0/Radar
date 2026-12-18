import { test, expect } from "@playwright/test";

const PAGES: [string, RegExp][] = [
  ["/", /Bitcoin writes/],
  ["/runes", /Runes, as they are written/],
  ["/ordinals", /Inscriptions, as they are revealed/],
  ["/network", /Blocks, fees and the mempool/],
  ["/ai", /Questions, answered from the chain/],
  ["/agent", /Observing|Paused|Offline/],
  ["/treasury", /Funds, policy and every decision on record/],
  ["/settings", /Configuration/],
];

test("every main page renders without client errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [path, heading] of PAGES) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toContainText(heading);
  }
  expect(errors).toEqual([]);
});

test("main navigation links work", async ({ page }) => {
  await page.goto("/");
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Explore" }).click();
  await expect(page).toHaveURL(/\/network$/);
  await page.getByRole("navigation", { name: "Section" }).getByRole("link", { name: "Runes" }).click();
  await expect(page).toHaveURL(/\/runes$/);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Agent" }).click();
  await expect(page).toHaveURL(/\/agent$/);
  await page.getByRole("navigation", { name: "Section" }).getByRole("link", { name: "Treasury" }).click();
  await expect(page).toHaveURL(/\/treasury$/);
});

test("global search jumps to a rune id and a block", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("search").first().getByRole("textbox");
  await box.fill("840000:3");
  await page.getByRole("button", { name: /Rune 840000:3/ }).first().click();
  await expect(page).toHaveURL(/\/runes\/840000(%3A|:)3/);
  await page.goto("/network/block/840000");
  await expect(page.locator("h1")).toContainText("840,000");
});

test("a historical transaction decodes its runestone and envelope", async ({ page }) => {
  await page.goto("/network/tx/e79134080a83fe3e0e06ed6990c5a9b63b362313341745707a2bff7d788a1375");
  await expect(page.getByText("DOG•GO•TO•THE•MOON").first()).toBeVisible();
  await expect(page.getByText("Inscription envelopes")).toBeVisible();
});

test("unknown records return 404", async ({ page }) => {
  expect((await page.goto("/network/tx/" + "0".repeat(64)))?.status()).toBe(404);
  expect((await page.goto("/runes/NOPE.NOPE"))?.status()).toBe(404);
  await expect(page.locator("h1")).toContainText("Nothing is written here");
});

test("operator controls are hidden from visitors and refused by the API", async ({ page, request }) => {
  await page.goto("/agent");
  await expect(page.getByRole("button", { name: /Pause agent|Resume agent/ })).toHaveCount(0);
  const r = await request.post("/api/agent/control", { data: { action: "pause" } });
  expect(r.status()).toBe(401);
});

test("chat answers from data and keeps the conversation", async ({ page }) => {
  await page.goto("/ai");
  await page.getByRole("textbox", { name: "Message" }).fill("What are the current fees?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator("text=Reading the chain…")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole("button", { name: /What are the current fees/ })).toBeVisible();
});

test.describe("operator", () => {
  test.skip(!process.env.SCRIBE_E2E_USER, "set SCRIBE_E2E_USER and SCRIBE_E2E_PASSWORD");
  test("signs in, pauses and resumes the agent", async ({ page }) => {
    await page.goto("/login?next=/agent");
    await page.getByLabel("Username").fill(process.env.SCRIBE_E2E_USER!);
    await page.getByLabel("Password").fill(process.env.SCRIBE_E2E_PASSWORD!);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/agent/);
    const btn = page.getByRole("button", { name: /Pause agent|Resume agent/ });
    const label = await btn.innerText();
    await btn.click();
    await expect(page.getByRole("button", { name: label.includes("Pause") ? /Resume agent/ : /Pause agent/ })).toBeVisible();
    await page.getByRole("button", { name: /Pause agent|Resume agent/ }).click();
    await expect(page.getByRole("button", { name: label })).toBeVisible();
  });
});
