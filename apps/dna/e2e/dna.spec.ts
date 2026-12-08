import { expect, test, type Page } from "@playwright/test";

const ORIGIN = `http://localhost:${process.env.DNA_E2E_PORT ?? "3001"}`;

const persona = async (page: Page, label: string) => {
  const res = await page.request.get("/api/demo");
  const list = (await res.json()).data as { address: string; label: string }[];
  return list.find((w) => w.label.includes(label))!.address;
};

test("overview renders the search and clearly labelled demo wallets", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /How it trades|behaviour tell us/i })).toBeVisible();
  await expect(page.getByText("Demo wallets (synthetic data, clearly labelled)").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Overview/ })).toHaveAttribute("aria-current", "page");
});

test("secrets typed into search are refused in the browser and never sent", async ({ page }) => {
  await page.goto("/explorer");
  const sent: string[] = [];
  page.on("request", (r) => r.url().includes("/api/") && r.method() !== "GET" && sent.push(r.url()));
  page.on("request", (r) => r.url().includes("/api/resolve") && sent.push(r.url()));
  const box = page.getByRole("main").getByLabel("Wallet address or ENS name");
  await box.fill("legal winner thank year wave sausage worth useful legal winner thank yellow");
  await box.press("Enter");
  await expect(page.getByRole("main").getByText(/looks like a seed phrase\. It was not sent/)).toBeVisible();
  await box.fill("4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318");
  await box.press("Enter");
  await expect(page.getByRole("main").getByText(/looks like a private key/)).toBeVisible();
  expect(sent).toEqual([]);
});

test("analyse a demo wallet end to end and inspect scores, labels and evidence", async ({ page }) => {
  const addr = await persona(page, "Cluster lead");
  await page.goto("/explorer");
  const box = page.getByRole("main").getByLabel("Wallet address or ENS name");
  await box.fill(addr);
  await page.getByRole("main").locator(`select[aria-label="Network"]`).first().selectOption("demo");
  await page.getByRole("main").getByRole("button", { name: "Analyze" }).click();
  await page.waitForURL(`**/wallet/demo/${addr}`);
  await expect(page.getByText("Summary")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("DEMO DATA").first()).toBeVisible();
  await expect(page.getByText(/Demo network\./)).toBeVisible();
  await expect(page.getByRole("button", { name: /Smart Money Candidate/ })).toBeVisible();
  // a score opens its components, method and supporting transactions
  await page.getByRole("button", { name: /^Profitability/ }).click();
  await expect(page.getByRole("heading", { name: "Profitability score" })).toBeVisible();
  await expect(page.getByText(/Method\./)).toBeVisible();
  await expect(page.getByText("Supporting transactions")).toBeVisible();
  // behaviour dimension opens linked transactions
  await page.getByRole("button", { name: /Entry timing/i }).click();
  await expect(page.getByText("Linked transactions")).toBeVisible();
});

test("trading intelligence filters trades by side", async ({ page }) => {
  const addr = await persona(page, "Swing");
  await page.request.post("/api/analyze", { data: { query: addr, network: "demo" }, headers: { origin: ORIGIN } });
  await page.goto(`/wallet/demo/${addr}/trading`);
  await expect(page.getByText(/trades match/)).toBeVisible({ timeout: 60_000 });
  await page.getByRole("radio", { name: "Sells" }).click();
  await expect(page.locator("tbody tr").first()).toContainText("Sell");
  const sides = await page.locator("tbody tr td:nth-child(2)").allInnerTexts();
  expect(sides.length).toBeGreaterThan(0);
  expect(sides.every((s) => s.includes("Sell"))).toBe(true);
});

test("relationship graph separates observed and inferred links; clicking a node opens that wallet", async ({ page }) => {
  const addr = await persona(page, "Cluster lead");
  await page.goto(`/wallet/demo/${addr}/connections`);
  await expect(page.getByRole("img", { name: "Wallet relationship graph" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Inferred link", { exact: true })).toBeVisible();
  const node = page.getByRole("link", { name: /Open profile of 0x/ }).first();
  const target = (await node.getAttribute("aria-label"))!.replace("Open profile of ", "");
  await node.click();
  await page.waitForURL(`**/wallet/demo/${target}`);
});

test("watch a wallet, run a check and see it on the watchlist", async ({ page }) => {
  const addr = await persona(page, "Momentum");
  await page.request.post("/api/analyze", { data: { query: addr, network: "demo" }, headers: { origin: ORIGIN } });
  await page.goto(`/wallet/demo/${addr}`);
  await expect(page.getByText("Summary")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Watch" }).click();
  await expect(page.getByRole("button", { name: "Unwatch" })).toBeVisible();
  await page.goto("/watchlist");
  await page.getByRole("button", { name: /Check now/ }).first().click();
  await expect(page.getByText(/checked just now/)).toBeVisible({ timeout: 60_000 });
});

test("compare two demo wallets", async ({ page }) => {
  const a = await persona(page, "Cluster lead");
  const b = await persona(page, "Swing");
  await page.goto(`/compare?w=demo:${a},demo:${b}`);
  await expect(page.getByText("Realized PnL").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("All compared wallets use synthetic demo data.")).toBeVisible();
  await expect(page.getByText("Swaps per month")).toBeVisible();
});

test("API rejects bad input and cross-origin writes", async ({ request }) => {
  const bad = await request.get("/api/profiles/demo/0x1234");
  expect(bad.status()).toBe(400);
  const xo = await request.post("/api/analyze", { data: { query: "0x52908400098527886E0F7030069857D2E4169EE7", network: "demo" }, headers: { origin: "https://evil.example" } });
  expect(xo.status()).toBe(403);
  const unknown = await request.get("/api/profiles/nonexistent-chain/0x52908400098527886e0f7030069857d2e4169ee7");
  expect(unknown.status()).toBe(404);
});

test("email sign-in with the dev sender links the workspace, merges a second device and signs out", async ({ page, browser, baseURL }) => {
  const email = `e2e-${Date.now()}@example.test`;

  // Device A: anonymous workspace, request a link from Settings. No email is sent; the UI says so.
  await page.goto("/settings");
  const panel = page.locator("#account");
  await expect(panel.getByText("Anonymous", { exact: true })).toBeVisible();
  await expect(page.getByTestId("sidebar-account")).toContainText("Sign in");
  await panel.getByLabel("Email address").fill(email);
  await panel.getByRole("button", { name: "Send sign-in link" }).click();
  await expect(panel.getByText(/No email was sent: delivery is not configured\. Check the server log/)).toBeVisible();
  const link = (await panel.getByRole("link", { name: /Open sign-in link/ }).getAttribute("href"))!;
  expect(link).toMatch(/\/auth\/verify\?token=[A-Za-z0-9_-]{43}$/);

  // Opening the link does not consume it; confirming does.
  await page.goto(link);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("This workspace is now linked to your email.")).toBeVisible();
  await page.getByRole("link", { name: "Continue to Settings" }).click();
  await expect(page.getByTestId("account-email")).toHaveText(email);
  await expect(page.getByTestId("sidebar-account")).toContainText(email);

  // The link is single-use.
  await page.goto(link);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(/already been used/)).toBeVisible();

  // Device B: watches a wallet anonymously, then signs in with the same email and merges.
  const ctx = await browser.newContext({ baseURL });
  const b = await ctx.newPage();
  const addr = await persona(b, "Swing");
  expect((await b.request.post("/api/watchlist", { data: { network: "demo", address: addr }, headers: { origin: ORIGIN } })).ok()).toBe(true);
  const req = await b.request.post("/api/auth/request", { data: { email: email.toUpperCase() }, headers: { origin: ORIGIN } });
  const body = (await req.json()).data as { sent: boolean; delivery: string; devLink: string };
  expect(body).toMatchObject({ sent: false, delivery: "log" });
  await b.goto(body.devLink);
  await expect(b.getByRole("checkbox")).toBeChecked();
  await b.getByRole("button", { name: "Sign in" }).click();
  await expect(b.getByTestId("merge-summary")).toContainText("Merged 1 watched wallet");
  const watch = (await (await b.request.get("/api/watchlist")).json()).data as { items: { address: string }[] };
  expect(watch.items.map((i) => i.address)).toContain(addr.toLowerCase());

  // Device A sees the merged watch too (same workspace).
  const watchA = (await (await page.request.get("/api/watchlist")).json()).data as { items: { address: string }[] };
  expect(watchA.items.map((i) => i.address)).toContain(addr.toLowerCase());

  // Signing out on device B leaves device A signed in.
  await b.goto("/settings");
  await b.locator("#account").getByRole("button", { name: "Sign out" }).click();
  await expect(b.locator("#account").getByText("Anonymous", { exact: true })).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByTestId("account-email")).toHaveText(email);
  await ctx.close();
});

test("auth API validates input and rejects cross-origin requests", async ({ request }) => {
  expect((await request.post("/api/auth/request", { data: { email: "not-an-email" }, headers: { origin: ORIGIN } })).status()).toBe(400);
  expect((await request.post("/api/auth/request", { data: { email: "a@example.test" }, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  expect((await request.post("/api/auth/verify", { data: { token: "x".repeat(43) }, headers: { origin: ORIGIN } })).status()).toBe(400);
  expect((await request.post("/api/auth/logout", { headers: { origin: ORIGIN } })).status()).toBe(409);
});
