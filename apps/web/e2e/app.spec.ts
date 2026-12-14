import { expect, test } from "@playwright/test";

/**
 * Runs against a live server backed by an index that has data (the worker
 * has processed at least one block). Assertions only check structure and
 * values that the API itself reports, never hard-coded market figures.
 */

test("status reports the index and providers", async ({ page, request }) => {
  const s = await (await request.get("/api/status")).json();
  expect(s.index?.height).toBeGreaterThan(0);
  await page.goto("/status");
  await expect(page.getByRole("heading", { name: /status/i }).first()).toBeVisible();
  await expect(page.getByText(String(s.index.height).replace(/\B(?=(\d{3})+(?!\d))/g, ",")).first()).toBeVisible();
});

test("overview and explorer render indexed runes", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  const list = await (await request.get("/api/runes?sort=holders&limit=1")).json();
  const top = list.items[0];
  await page.goto("/runes?sort=holders");
  await expect(page.getByText(top.spacedName).first()).toBeVisible();
  await page.getByText(top.spacedName).first().click();
  await expect(page).toHaveURL(new RegExp(`/runes/${encodeURIComponent(top.id)}|/runes/${top.id}`));
  await expect(page.getByRole("heading", { name: top.spacedName })).toBeVisible();
  expect(errors).toEqual([]);
});

test("global search resolves a rune", async ({ page, request }) => {
  const list = await (await request.get("/api/runes?sort=holders&limit=1")).json();
  const top = list.items[0];
  await page.goto("/");
  await page.keyboard.press("/");
  await page.keyboard.type(top.spacedName.replace(/•/g, ""));
  await expect(page.getByRole("option").first()).toContainText(top.spacedName);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: top.spacedName })).toBeVisible();
});

test("register, keep a watchlist and create an alert", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.test`;
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/watchlists");
  await page.getByPlaceholder("New list").fill("Research");
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page.getByText("This list is empty")).toBeVisible();
  await page.getByLabel("Reference").fill("UNCOMMON•GOODS");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("link", { name: "UNCOMMON•GOODS" }).first()).toBeVisible();

  // invalid address is rejected server-side, not stored
  await page.getByLabel("Item type").selectOption("WALLET");
  await page.getByLabel("Reference").fill("not-an-address");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(/address/i).last()).toBeVisible();

  const res = await page.request.post("/api/alerts/rules", {
    headers: { origin: new URL(page.url()).origin },
    data: { type: "NEW_ETCHING", name: "Any new etching", params: {}, channels: ["IN_APP"] },
  });
  expect(res.status(), await res.text()).toBeLessThan(300);
  await page.goto("/alerts");
  await page.getByRole("tab", { name: "Rules" }).click();
  await expect(page.getByText("Any new etching")).toBeVisible();
});

test("writes without a same-origin header are refused", async ({ request }) => {
  const r = await request.post("/api/watchlists", { data: { name: "x" }, headers: { origin: "https://evil.example" } });
  expect(r.status()).toBe(403);
});
