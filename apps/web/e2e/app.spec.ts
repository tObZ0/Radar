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
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: /Dashboard/ })).toBeVisible();
  await expect(page.locator("g.rc-ring-slot").first()).toBeVisible();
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
  await page.goto("/dashboard");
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
  await expect(page).toHaveURL(/\/dashboard$/);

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

test("landing page shows live data from the index", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { blocks } = await (await request.get("/api/blocks?limit=36")).json();
  expect(blocks.length).toBeGreaterThan(0);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Read the runes/ })).toBeVisible();
  // the live tag and the ring centre both report the latest indexed block
  const tip = (blocks[0].height as number).toLocaleString("en-US");
  await expect(page.getByText(tip).first()).toBeVisible();
  await expect(page.locator("g.rc-ring-slot")).toHaveCount(Math.min(36, blocks.length));
  // hovering an older block switches the readout
  if (blocks.length > 3) {
    await page.locator("g.rc-ring-slot").nth(3).hover({ force: true });
    await expect(page.getByText(/blocks ago/)).toBeVisible();
  }
  await page.getByRole("link", { name: "Open the dashboard" }).first().click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(errors).toEqual([]);
});

test("features tour renders every instrument with live panels", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/features");
  for (const t of ["Rune Explorer", "Wallet Intelligence", "Smart Money", "Etching Monitor", "Rune Flow", "AI Rune Analyst", "Alerts", "Watchlists & Notes"]) {
    await expect(page.getByRole("heading", { level: 2, name: t })).toBeAttached();
  }
  await page.locator("#explorer").scrollIntoViewIfNeeded();
  await expect(page.getByText("Most-held runes")).toBeVisible();
  await expect(page.locator("#explorer table tbody tr").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("block API reports per-block rune activity", async ({ request }) => {
  const r = await request.get("/api/blocks?limit=5");
  expect(r.ok()).toBe(true);
  const { blocks } = await r.json();
  for (const b of blocks) {
    expect(b.mintTxs).toBeLessThanOrEqual(b.runeTxs);
    expect(b.transfers).toBeLessThanOrEqual(b.runeTxs);
  }
  for (let i = 1; i < blocks.length; i++) expect(blocks[i].height).toBeLessThan(blocks[i - 1].height);
  expect((await request.get("/api/blocks?limit=500")).status()).toBe(400);
});

test("share cards: pages advertise a real 1200×630 PNG", async ({ page, request }) => {
  for (const path of ["/", "/features"]) {
    await page.goto(path);
    const og = await page.locator('meta[property="og:image"]').getAttribute("content");
    expect(og).toBeTruthy();
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
    const res = await request.get(new URL(og!).pathname);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
    const buf = await res.body();
    expect(buf.readUInt32BE(16)).toBe(1200);
    expect(buf.readUInt32BE(20)).toBe(630);
  }
});
