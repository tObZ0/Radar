import { expect, test } from "@playwright/test";
import { installWallet, signIn } from "./wallet";

const LIVE = process.env.LIVE_RPC === "1";

test("landing page navigation and CTAs", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "See what's moving onchain." })).toBeVisible();
  for (const s of ["Supported networks", "How RADAR works", "Frequently asked questions"]) await expect(page.getByRole("heading", { name: s })).toBeVisible();
  await expect(page.getByText("Robinhood Chain", { exact: true }).first()).toBeVisible();
  await page.getByTestId("explore").click();
  await expect(page).toHaveURL(/#product/);
  await page.getByRole("button", { name: /Is Robinhood Chain the same/ }).click();
  await expect(page.getByText(/Ethereum layer-2 network/)).toBeVisible();
  await page.getByTestId("launch-app").click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText("Intelligence dashboard")).toBeVisible();
});

test("sidebar navigation reaches every app page", async ({ page }) => {
  await page.goto("/app");
  const pages: [string, RegExp][] = [
    ["Discover", /Token discovery/],
    ["Tokens", /Token explorer/],
    ["Wallets", /Wallet explorer/],
    ["Liquidity", /Liquidity monitoring/],
    ["Whales", /Large transactions/],
    ["Contracts", /Smart contract intelligence/],
    ["Deployers", /Deployer investigation/],
    ["Rug Replay", /^Rug Replay$/],
    ["Transactions", /Transaction explorer/],
    ["Alerts", /^Alerts$/],
    ["Watchlist", /Saved tokens/],
    ["Settings", /^Settings$/],
  ];
  for (const [link, heading] of pages) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
});

test("network switching persists and rescopes the dashboard", async ({ page }) => {
  await page.goto("/app");
  await page.locator("#network-select").selectOption("base");
  await expect(page.getByRole("heading", { level: 1, name: /Base/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /Base/ })).toBeVisible();
  await page.locator("#network-select").selectOption("robinhood-testnet");
  await expect(page.getByRole("heading", { level: 1, name: /Robinhood Chain Testnet/ })).toBeVisible();
  await expect(page.getByText("testnet").first()).toBeVisible();
});

test("token scanner validates input and routes to analysis", async ({ page }) => {
  await page.goto("/app/tokens");
  const form = page.getByTestId("token-scan");
  await form.getByLabel("Address").fill("0x1234");
  await form.getByRole("button", { name: /Analyze token/ }).click();
  await expect(form.getByRole("alert")).toContainText("valid EVM address");
  await form.getByLabel("Network").selectOption("ethereum");
  await form.getByLabel("Address").fill("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
  await form.getByRole("button", { name: /Analyze token/ }).click();
  await expect(page).toHaveURL(/\/app\/token\/ethereum\/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/);
  if (LIVE) {
    await expect(page.getByRole("heading", { level: 1 })).toContainText("WETH");
    await expect(page.getByTestId("token-stats")).toContainText("Total supply");
  } else {
    // Without RPC access the page must show an error state, not fabricated data.
    await expect(page.getByRole("alert").filter({ hasText: /could not load|rate limited/i })).toBeVisible();
    await expect(page.getByTestId("token-stats")).toHaveCount(0);
  }
});

test("rug replay validates input, keeps window controls in the URL, and never fabricates a replay", async ({ page }) => {
  await page.goto("/app/replay");
  const form = page.getByTestId("replay-scan");
  await form.getByLabel("Address").fill("0xnope");
  await form.getByRole("button", { name: /Replay/ }).click();
  await expect(form.getByRole("alert")).toContainText("valid EVM address");
  await form.getByLabel("Network").selectOption("ethereum");
  await form.getByLabel("Address").fill("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
  await form.getByRole("button", { name: /Replay/ }).click();
  await expect(page).toHaveURL(/\/app\/replay\?chain=ethereum&address=0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/);
  await page.getByRole("group", { name: "Window length" }).getByRole("button", { name: "1 hour" }).click();
  await page.getByRole("group", { name: "Window anchor" }).getByRole("button", { name: "Most recent" }).click();
  await expect(page).toHaveURL(/window=1&anchor=latest/);
  // With RPC access a real replay renders; without it the page shows an error state, never a fabricated replay.
  const verdict = page.getByTestId("replay-verdict");
  const failure = page.getByRole("alert").filter({ hasText: /could not load|rate limited/i });
  await expect(LIVE ? verdict : verdict.or(failure)).toBeVisible({ timeout: 90_000 });
  if (await verdict.isVisible()) {
    await expect(page.getByTestId("replay-scrubber")).toBeVisible();
    await page.getByTestId("replay-play").click();
    await expect(page.getByTestId("replay-play")).toHaveAccessibleName("Pause");
  } else {
    await expect(page.getByTestId("replay-player")).toHaveCount(0);
  }
});

test("wallet scanner validates input and routes to analysis", async ({ page }) => {
  await page.goto("/app/wallets");
  const form = page.getByTestId("wallet-scan");
  await form.getByLabel("Address").fill("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96046");
  await form.getByRole("button", { name: /Analyze wallet/ }).click();
  await expect(form.getByRole("alert")).toContainText("Checksum");
  await form.getByLabel("Address").fill("0xd8da6bf26964af9d7eed9e03e53415d37aa96045");
  await form.getByRole("button", { name: /Analyze wallet/ }).click();
  await expect(page).toHaveURL(/\/app\/wallet\/robinhood\/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045/);
  if (LIVE) await expect(page.getByTestId("wallet-stats")).toContainText("ETH balance");
  else await expect(page.getByRole("alert").first()).toBeVisible();
});

test("global search classifies tx hashes and routes", async ({ page }) => {
  await page.goto("/app");
  const hash = "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060";
  await page.getByTestId("global-search").fill(hash);
  const option = page.getByRole("option").first();
  await expect(option).toContainText("Transaction");
  await option.click();
  await expect(page).toHaveURL(new RegExp(`/app/transactions\\?chain=robinhood&hash=${hash}`));
  await expect(page.getByRole("heading", { level: 1, name: "Transaction explorer" })).toBeVisible();
});

test("global search handles addresses (with or without RPC)", async ({ page }) => {
  await page.goto("/app");
  await page.keyboard.press("/");
  await page.keyboard.type("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
  await expect(page.getByRole("option").first()).toContainText(/wallet/i);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\/wallet\//);
});

test("wallet connection + SIWE, watchlist persistence and alert management", async ({ page }) => {
  await installWallet(page);
  await page.goto("/app/watchlist");
  await expect(page.getByTestId("auth-required")).toBeVisible();
  await signIn(page);
  await expect(page.getByTestId("watchlist").first()).toContainText("Default");

  // add an item through the UI
  await page.getByRole("button", { name: "Add" }).first().click();
  const f = page.getByTestId("add-item-form");
  await f.getByLabel("Kind").selectOption("TOKEN");
  await f.getByLabel("Network").selectOption("bsc");
  await f.getByLabel("Address").fill("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c");
  await f.getByLabel("Label").fill("WBNB");
  await f.getByRole("button", { name: "Add" }).click();
  await expect(page.getByTestId("watch-item")).toHaveCount(1);
  await expect(page.getByTestId("watch-item")).toContainText("WBNB");

  // survives refresh (server-side persistence + session cookie)
  await page.reload();
  await expect(page.getByTestId("watch-item")).toContainText("WBNB");

  // alerts: create, toggle, delete
  await page.goto("/app/alerts");
  await page.getByTestId("new-alert").click();
  const af = page.getByTestId("alert-form");
  await af.getByLabel("Type").selectOption("LARGE_SWAP");
  await af.getByLabel("Network").selectOption("bsc");
  await af.getByLabel(/Token or pool address/).fill("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c");
  await af.getByRole("button", { name: "Create alert" }).click();
  await expect(af.getByRole("alert")).toContainText("Min swap USD is required");
  await af.getByLabel("Min swap USD").fill("250000");
  await af.getByLabel("Name").fill("Big WBNB swaps");
  await af.getByRole("button", { name: "Create alert" }).click();
  const rules = page.getByTestId("alert-rules");
  await expect(rules).toContainText("Big WBNB swaps");
  await rules.getByRole("switch").first().click();
  await expect(rules.getByRole("switch").first()).toHaveAttribute("data-state", "unchecked");
  await page.reload();
  await expect(page.getByTestId("alert-rules").getByRole("switch").first()).toHaveAttribute("data-state", "unchecked");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("alert-rules").getByRole("button", { name: "Delete" }).first().click();
  await expect(page.getByText("No alert rules yet")).toBeVisible();

  // sign out ends the session server-side
  await page.goto("/app/settings");
  await page.getByTestId("sign-out").click();
  await expect(page.getByTestId("auth-required")).toBeVisible();
});

test("watch button toggles from an entity page", async ({ page }) => {
  await installWallet(page);
  await page.goto("/app/wallet/ethereum/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
  await signIn(page);
  const btn = page.getByTestId("watch-toggle");
  await expect(btn).toHaveText(/Watch/);
  await btn.click();
  await expect(btn).toHaveText(/Watching/);
  await page.goto("/app/watchlist");
  await expect(page.getByTestId("watch-item")).toHaveCount(1);
  await expect(page.getByTestId("watch-item")).toContainText("wallet");
  await page.getByTestId("remove-item").click();
  await expect(page.getByTestId("watch-item")).toHaveCount(0);
});

test("settings shows live system status", async ({ page }) => {
  await page.goto("/app/settings");
  const s = page.getByTestId("system-status");
  await expect(s).toContainText("Database");
  await expect(s).toContainText("ok");
  await expect(s).toContainText("Indexer worker");
});
