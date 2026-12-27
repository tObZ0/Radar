// The journeys a person takes through the app, driven in a real browser. Used in demo and chain mode.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export function playwright() { try { return require("playwright"); } catch { return createRequire("/")("playwright"); } }
export const step = async (label, fn) => { const t = Date.now(); try { const r = await fn(); console.log(`  ok  ${label} (${Date.now() - t} ms)`); return r; } catch (e) { e.message = `${label}: ${e.message}`; throw e; } };
export const get = async (page, path) => page.evaluate(async (p) => (await fetch(p)).json(), path);
export const post = async (page, path, json) => page.evaluate(async ([p, j]) => { const r = await fetch(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(j) }); return { status: r.status, body: await r.json() }; }, [path, json]);

export async function fillLaunch(page, x) {
  await page.getByRole("radio", { name: new RegExp(`^${x.type}`) }).check();
  await page.getByLabel("Name", { exact: true }).fill(x.name);
  await page.getByLabel("Ticker", { exact: true }).fill(x.symbol);
  await page.getByLabel("Description").fill(x.description ?? "Test project used by the automated browser checks.");
  if (x.buyTax) { await page.getByLabel("Buy tax").selectOption(String(x.buyTax)); await page.getByLabel("Sell tax").selectOption(String(x.sellTax)); }
  if (x.limit) await page.getByLabel(/Wallet limit/).fill(String(x.limit));
  if (x.quote) await page.getByText(x.quote, { exact: true }).click();
  if (x.image) { await page.locator("input[type=file]").setInputFiles({ name: "mark.png", mimeType: "image/png", buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 200 } }) }); await page.getByAltText("Your project image").waitFor(); }
}
/** Requests a permit, checks the four stages, issues the launch and returns its address. */
export async function issue(page) {
  const box = page.getByTestId("permit-status");
  await page.getByRole("button", { name: "Request permit" }).click();
  await box.getByText("Platform permit Done").waitFor({ timeout: 30_000 });
  await box.getByRole("button", { name: "Issue launch" }).click();
  await box.getByText("Launch issued Done").waitFor({ timeout: 40_000 });
  await page.getByRole("link", { name: "Open the token page" }).click();
  await page.waitForURL(/\/token\//);
  const address = page.url().split("/").pop();
  assert.match(address, /^0x[0-9a-fA-F]{36}[dD]565$/);
  return address;
}
export async function buy(page, amount) {
  const p = page.getByTestId("trade-panel");
  await p.getByRole("button", { name: "Buy", exact: true }).click();
  await p.getByTestId("trade-amount").fill(String(amount));
  await p.getByRole("button", { name: "Review buy" }).click();
  await p.getByTestId("safety").getByText(/Permit verified/).waitFor();
  await p.getByRole("button", { name: "Confirm buy" }).click();
  await done(page, /^Bought /);
}
export async function sell(page, preset) {
  const p = page.getByTestId("trade-panel");
  await p.getByRole("button", { name: "Sell", exact: true }).first().click();
  await p.getByRole("button", { name: preset, exact: true }).click();
  await p.getByRole("button", { name: "Sell", exact: true }).last().click();
  await done(page, /^Sold /);
}
/** Waits for a success message and marks it, so the next one cannot be confused with it. */
export async function done(page, text) {
  const t = page.locator("[role=status]:not([data-seen])").filter({ hasText: text }).last();
  await t.waitFor({ timeout: 20_000 }).catch(async (e) => { throw new Error(`${e.message}\nPage alerts: ${(await page.locator("[role=alert], .text-rust").allInnerTexts()).join(" | ")}`); });
  await t.evaluate((el) => el.setAttribute("data-seen", ""));
}
export function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of (4\d\d)/.test(m.text())) errors.push(m.text()); });
  return errors;
}

/** Launch, trade, graduate, earn and claim. `connect` opens a wallet session. */
export async function journey(page, url, { connect, demo }) {
  const name = `Meadow Relay ${demo ? "A" : "B"}`;
  await page.goto(`${url}/create`);
  await connect(page);
  const token = await step("create a taxed launch with an image through a permit", async () => { await fillLaunch(page, { type: "Taxed", name, symbol: "MRLY", buyTax: 2, sellTax: 3, image: true }); return issue(page); });
  await step("save to watchlist and set progress, graduation and price alerts", async () => {
    await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
    for (const [type, n] of [["progress", 40], ["graduation"], ["price_up", 50], ["price_down", 90]]) {
      await page.getByLabel("Alert when").selectOption(type); if (n) await page.getByLabel("Percent").fill(String(n));
      await page.getByRole("button", { name: "Set alert" }).click(); await done(page, /^Alert set/);
    }
  });
  await step("buy on the curve", () => buy(page, 60));
  let t = await get(page, `/api/tokens/${token}`);
  assert.equal(t.holders, 1); assert.ok(t.progressBps > 4000); assert.ok(t.image);
  await step("sell on the curve", () => sell(page, "25%"));
  const after = await get(page, `/api/tokens/${token}`);
  assert.ok(after.progressBps < t.progressBps); assert.equal(after.trades.length, 2);
  await step("claim creator fees and post an update", async () => {
    await page.goto(`${url}/creator`); const row = page.getByTestId("launch-row").first();
    await row.getByRole("button", { name: "Claim fees" }).click(); await done(page, /in fees/);
    await row.getByRole("button", { name: "Post update" }).click(); await row.getByRole("textbox").fill("The first relay is running."); await row.getByRole("button", { name: "Post update" }).last().click(); await done(page, /^Update posted/);
    await page.goto(`${url}/token/${token}`); await page.getByRole("button", { name: "Updates (1)" }).click(); await page.getByText("The first relay is running.").waitFor();
  });
  await step("buy the rest of the curve and graduate", async () => { await buy(page, 400); await page.getByTestId("status").getByRole("heading", { name: "Graduated" }).waitFor(); });
  t = await get(page, `/api/tokens/${token}`);
  assert.equal(t.graduated, true); assert.match(t.safety.find((s) => s.id === "liquidity").status, /confirmed|ok|pass|verified/);
  await step("buy and sell in the pool with tax", async () => { await buy(page, 30); await sell(page, "25%"); await sell(page, "25%"); });
  await step("claim holder dividends", async () => {
    await page.goto(`${url}/rewards`);
    const row = page.getByTestId("reward").filter({ hasText: name }); await row.getByRole("button", { name: "Claim" }).click(); await done(page, /^Claimed /);
    const me = t.creator; const r = await get(page, `/api/rewards?account=${me}`);
    assert.equal(r.history.length, 1); assert.ok(BigInt(r.history[0].amount) > 0n);
    const item = r.items.find((i) => i.token.toLowerCase() === token.toLowerCase()); assert.equal(item.claimed, r.history[0].amount); assert.ok(BigInt(item.totalPaid) > 0n);
  });
  await step("alerts fired in the app", async () => {
    await page.getByRole("button", { name: /^Alerts/ }).click(); const d = page.getByRole("dialog", { name: "Alerts" });
    for (const x of [/reached .*% sold/, /MRLY graduated/, /MRLY is up/]) await d.getByText(x).waitFor();
    await d.getByRole("link", { name: "Manage alerts" }).click(); await page.waitForURL(/watchlist/);
    await page.getByTestId("token-card").filter({ hasText: name }).waitFor();
    assert.equal(await page.getByTestId("alert-row").filter({ hasText: "Triggered" }).count(), 3);
    await page.getByTestId("alert-row").filter({ hasText: "Active" }).getByRole("button", { name: "Delete" }).click(); await page.waitForFunction(() => document.querySelectorAll("[data-testid=alert-row]").length === 3);
  });
  await step("portfolio lists the holding and the launch", async () => { await page.goto(`${url}/portfolio`); await page.getByRole("link", { name: new RegExp(name) }).nth(1).waitFor(); });
  await step("search finds it by name, ticker and address", async () => {
    await page.goto(`${url}/discover`);
    for (const q of [name.toLowerCase(), "mrly", token]) { await page.getByLabel("Search").fill(q); await page.waitForURL((u) => u.searchParams.get("q") === q); await page.waitForFunction(() => document.querySelectorAll("[data-testid=token-card]").length === 1); }
  });
  return token;
}
