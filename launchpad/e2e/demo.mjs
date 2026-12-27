// Demo mode, start to finish.
import assert from "node:assert/strict";
import { app, freshDb, stopAll } from "./serve.mjs";
import { fillLaunch, get, issue, journey, playwright, post, step, watchErrors } from "./flows.mjs";
console.log("Demo mode");
const a = await app(3411, { CHAIN_MODE: "demo", DATABASE_URL: process.env.E2E_DATABASE_URL ?? freshDb("e2e-demo"), DEMO_ACTIVITY: "off", ANTHROPIC_API_KEY: "" });
const browser = await playwright().chromium.launch();
const connect = async (page) => { await page.getByRole("banner").getByRole("button", { name: "Connect wallet" }).click(); await page.getByRole("button", { name: /^Demo wallet/ }).click(); await page.getByTestId("account").waitFor(); };
const open = async () => { const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); return [p, watchErrors(p)]; };

const main = async () => { const [page, errors] = await open(); await journey(page, a.url, { connect, demo: true }); assert.deepEqual(errors, []); };
const browse = async () => {
  const [page, errors] = await open();
  await page.goto(a.url);
  await step("home: a changed term breaks a real signature", async () => {
    const d = page.getByTestId("permit-demo"); await d.getByText("Signature valid").waitFor();
    await d.getByRole("button", { name: "Raise sell tax" }).click(); await d.getByText("Rejected").waitFor();
    await d.getByRole("button", { name: "Undo" }).click(); await d.getByText("Signature valid").waitFor();
  });
  await step("home: launch type links and the project prompt open a prepared form", async () => {
    await page.getByRole("link", { name: /Start a Fair Launch/ }).click(); await page.waitForURL(/create\?type=fair/); await page.waitForFunction(() => document.querySelector("input[name=kind]:checked")?.closest("label")?.textContent.includes("Fair Launch"));
    await page.goto(a.url); await page.getByLabel("Your project").fill("Tide gauges for small harbours"); await page.getByRole("button", { name: "Draft my launch" }).click();
    await page.waitForURL(/idea=/); await page.waitForFunction(() => document.querySelector("[data-testid=assistant] textarea")?.value === "Tide gauges for small harbours");
  });
  await step("every filter and sort returns the right launches", async () => {
    const rules = { "Tax-free": (t) => t.kind === "taxfree", Taxed: (t) => t.kind === "taxed", "Fair Launch": (t) => t.kind === "fair", "Graduating soon": (t) => !t.graduated && t.progressBps >= 7000, Graduated: (t) => t.graduated, "Priced in OKB": (t) => t.quote === "OKB", "Priced in xStocks": (t) => t.quote !== "OKB", All: () => true };
    await page.goto(`${a.url}/discover`);
    const keys = { "Tax-free": "taxfree", Taxed: "taxed", "Fair Launch": "fair", "Graduating soon": "soon", Graduated: "graduated", "Priced in OKB": "okb", "Priced in xStocks": "xstocks" };
    for (const [label, ok] of Object.entries(rules)) {
      const res = label !== "All" && page.waitForResponse((r) => r.url().includes("/api/tokens?") && r.url().includes(`filter=${keys[label]}&`) && r.ok(), { timeout: 8000 });
      await page.getByRole("group", { name: "Filter" }).getByRole("button", { name: label, exact: true }).click();
      if (label !== "All") { const { items } = await (await res).json(); assert.ok(items.length > 0, label); assert.ok(items.every(ok), label); await page.waitForFunction((n) => document.querySelectorAll("[data-testid=token-card]").length === n, items.length); }
    }
    const val = { newest: (t) => t.createdAt, mcap: (t) => t.marketCap * rate[t.quote], volume: (t) => t.volume24h * rate[t.quote], progress: (t) => t.progressBps };
    const rate = Object.fromEntries((await get(page, "/api/config")).quotes.map((q) => [q.symbol, q.usdRate]));
    for (const s of Object.keys(val)) { const v = (await get(page, `/api/tokens?sort=${s}&limit=48`)).items.map(val[s]); assert.deepEqual(v, [...v].sort((x, y) => y - x), s); }
    await page.getByLabel("Search").fill("no such project"); await page.getByText("No projects match").waitFor();
  });
  await step("leaderboards rank tokens and creators", async () => { await page.goto(`${a.url}/leaderboards`); await page.getByText("Top by 24h volume").waitFor(); await page.getByText(/^\d+ graduated$/).first().waitFor(); });
  await step("no page scrolls sideways on a phone", async () => {
    const { items } = await get(page, "/api/tokens?filter=graduated"); await page.setViewportSize({ width: 360, height: 780 });
    for (const path of ["/", "/discover", "/create", "/leaderboards", "/portfolio", "/watchlist", ...items.map((t) => `/token/${t.address}`)]) {
      await page.goto(a.url + path); await page.waitForLoadState("networkidle");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
    }
  });
  assert.deepEqual(errors, []);
};
const assistant = async () => {
  const [page, errors] = await open();
  await page.goto(`${a.url}/create`); await connect(page);
  await step("the assistant drafts, revises and fills in the form", async () => {
    const box = page.getByTestId("assistant"); await box.getByText(/not an AI model/).waitFor();
    await box.getByRole("textbox").fill("Orchard sensors for small farms. Reward holders with a 3% tax."); await box.getByRole("button", { name: "Suggest a launch" }).click();
    const s = box.getByTestId("suggestion"); await s.getByText("Taxed, priced in OKB.").waitFor(); await s.getByText("Tax 3% buy, 3% sell.").waitFor();
    await box.getByRole("textbox").fill("set sell tax to 5% and name it Orchard Signal"); await box.getByRole("button", { name: "Update draft" }).click();
    await s.getByText("Tax 3% buy, 5% sell.").waitFor(); await s.getByRole("button", { name: "Apply to the form" }).click();
    assert.equal(await page.getByLabel("Name", { exact: true }).inputValue(), "Orchard Signal"); assert.equal(await page.getByLabel("Sell tax").inputValue(), "5");
    await issue(page); await page.getByRole("heading", { name: "Orchard Signal", exact: true }).waitFor();
  });
  await step("changed, replayed and stolen permits are refused", async () => {
    const draft = { kind: "taxed", name: "Permit Probe", symbol: "PROBE", description: "Checks that permits cannot be altered.", quote: "OKB", buyTaxPct: 1, sellTaxPct: 1 };
    const { body: p } = await post(page, "/api/permits", draft);
    const send = (over = {}, id = p.permitId) => post(page, "/api/launches", { terms: { ...p.terms, ...over }, permitId: id, signature: p.signature });
    for (const over of [{ sellTaxBps: 500 }, { name: "Other" }, { target: "1" }, { creator: "0x000000000000000000000000000000000000dEaD" }]) { const r = await send(over); assert.ok(r.status >= 400, JSON.stringify([over, r])); }
    assert.equal((await send()).status, 200); assert.ok((await send()).status >= 400);
  });
  await step("bad input is refused and assistant requests are rate limited", async () => {
    for (const bad of [{ symbol: "BAD!" }, { name: "x".repeat(40) }, { sellTaxPct: 9 }, { quote: "NOPE" }]) assert.ok((await post(page, "/api/permits", { kind: "taxed", name: "Valid Name", symbol: "VALID", description: "A long enough description here.", quote: "OKB", buyTaxPct: 1, sellTaxPct: 1, ...bad })).status >= 400);
    const codes = []; for (let i = 0; i < 9; i++) codes.push((await post(page, "/api/ai/assist", { messages: [{ role: "user", content: "a tool for libraries" }] })).status);
    assert.ok(codes.includes(429), codes.join());
  });
  await step("a Fair Launch priced in an xStock enforces its wallet limit", async () => {
    await page.goto(`${a.url}/create`); await fillLaunch(page, { type: "Fair Launch", name: "Commons Press", symbol: "CMNS", limit: 20, quote: "NVDAx" }); const token = await issue(page);
    const p = page.getByTestId("trade-panel"); await p.getByTestId("trade-amount").fill("21"); await p.getByText("This launch allows 20 shares per wallet.").waitFor();
    assert.ok((await post(page, "/api/trades", { token, side: "buy", amount: "21" })).status >= 400);
    assert.equal((await post(page, "/api/trades", { token, side: "buy", amount: "20" })).status, 200);
    assert.ok((await post(page, "/api/trades", { token, side: "buy", amount: "1" })).status >= 400);
    assert.equal((await post(page, "/api/trades", { token, side: "sell", amount: "5" })).status, 200);
  });
  assert.deepEqual(errors, []);
};
const results = await Promise.allSettled([main(), browse(), assistant()]);
await browser.close(); stopAll();
const failed = results.filter((r) => r.status === "rejected");
for (const f of failed) console.error(`  FAIL ${f.reason.message}\n${a.log().slice(-1200)}`);
console.log(failed.length ? "Demo mode: failed" : "Demo mode: passed"); process.exit(failed.length ? 1 : 0);
