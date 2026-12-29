/**
 * End-to-end check of every page and flow, in a real browser against a production build.
 *   npm run build && npm run test:e2e
 * Options (environment): E2E_DATABASE_URL (default: a new SQLite file), E2E_KEYS=1 (turn on the
 * AI and image paths, answered by local stand-ins), E2E_PORT, E2E_SHOTS (folder for screenshots).
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";
import { creator, GOOD, impostor, mock, NOT_PONS, OTHER, startMocks } from "./mocks.mjs";

const root = path.resolve(import.meta.dirname, "..");
const keys = process.env.E2E_KEYS === "1";
const port = Number(process.env.E2E_PORT || 3210);
const base = `http://localhost:${port}`;
const mocks = `http://127.0.0.1:${port + 1}`;
const SECRET = "sk-test-do-not-leak";
const env = { ...process.env, PORT: String(port), ROBINHOOD_RPC_URL: mocks, RATE_CHAT_PER_MINUTE: "25", RATE_GENERATE_PER_MINUTE: "40", RATE_PUBLISH_PER_MINUTE: "40",
  DATABASE_URL: process.env.E2E_DATABASE_URL || `file:${mkdtempSync(path.join(tmpdir(), "sprylo-e2e-"))}/e2e.db`, NEXT_TELEMETRY_DISABLED: "1",
  ADMIN_PASSWORD_SHA256: createHash("sha256").update("let-me-moderate").digest("hex") };
for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_MODEL", "IMAGE_API_KEY", "OPENAI_API_KEY", "ONCHAIN_VERIFICATION"]) delete env[k];
if (keys) Object.assign(env, { ANTHROPIC_API_KEY: SECRET, ANTHROPIC_BASE_URL: mocks, IMAGE_API_KEY: `${SECRET}-img`, IMAGE_API_BASE_URL: `${mocks}/img` });

const mockServer = await startMocks(port + 1);
const app = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
app.stdout.on("data", (d) => (log += d));
app.stderr.on("data", (d) => (log += d));
for (let i = 0; i < 60 && !(await fetch(`${base}/api/status`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
context.setDefaultTimeout(8000);
await context.route(/ponsfamily\.com/, (r) => r.fulfill({ contentType: "text/html", body: "<title>Pons</title>" }));
const problems = [];
const watch = (p) => {
  p.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  // Failed requests are expected in the error tests below.
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text().slice(0, 300)}`));
};
const page = await context.newPage();
watch(page);
const shot = (name, p = page) => process.env.E2E_SHOTS && p.screenshot({ path: path.join(process.env.E2E_SHOTS, `${keys ? "keys" : "demo"}-${name}.png`) });
const clip = () => page.evaluate(() => navigator.clipboard.readText());
const seen = (locator) => locator.first().waitFor({ state: "visible" });

/** A page with a browser wallet in it. The wallet signs with a real key, here in the test. */
async function walletPage(ctx, account) {
  const p = await ctx.newPage();
  watch(p);
  await p.exposeFunction("signForTest", (raw) => account.signMessage({ message: { raw } }));
  await p.addInitScript((address) => {
    let allowed = false;
    window.decline = false;
    const provider = {
      request: async ({ method, params }) => {
        if (method === "eth_requestAccounts") allowed = true;
        if (method === "eth_requestAccounts" || method === "eth_accounts") return allowed ? [address] : [];
        if (method === "eth_chainId") return "0x1237";
        if (method === "personal_sign") { if (window.decline) throw Object.assign(new Error("User rejected"), { code: 4001 }); return window.signForTest(params[0]); }
        return null;
      },
      on: () => {}, removeListener: () => {},
    };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "350670db-19fa-4704-a166-e52e178b59d2", name: "Test Wallet", rdns: "dev.test", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>" }, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }, account.address);
  return p;
}
const launchSteps = async (p) => {
  await p.getByRole("region", { name: "Generated launch" }).getByRole("link", { name: "Launch on Pons" }).click();
  const region = p.getByRole("region", { name: "Launch on Pons" });
  await region.getByRole("button", { name: "Connect wallet" }).click();
  await region.getByRole("button", { name: "Test Wallet" }).click();
  await seen(region.getByText("You'll sign a free message"));
  return region;
};

let failed = 0;
async function step(name, run) {
  try { await run(); console.log(`  ok    ${name}`); }
  catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${String(e.message).split("\n").slice(0, 6).join("\n        ")}`); await shot(`fail-${failed}`); }
}

let name = "", ticker = "", draftUrl = "", tokenUrl = "";
const studio = page.getByRole("region", { name: "Chat with Sprylo" });
const panel = page.getByRole("region", { name: "Generated launch" });
const say = async (region, label, text) => { await region.getByLabel(label).fill(text); await region.getByRole("button", { name: "Send" }).click(); };

console.log(`Sprylo end to end: ${env.DATABASE_URL.startsWith("postgres") ? "Postgres" : "SQLite"}, ${keys ? "AI and image keys on (local stand-ins)" : "no keys (built-in replies and sprites)"}`);

await step("home: hero, steps, fresh launches, chain status", async () => {
  await page.goto(base);
  await seen(page.getByRole("heading", { level: 1, name: /Launch a token\.\s*Meet its pixel agent\./ }));
  for (const t of ["Describe", "Generate", "Launch on Pons"]) await seen(page.getByRole("heading", { name: t }));
  assert.equal(await page.locator("article").count(), 4);
  await seen(page.getByTitle("Robinhood Chain is online"));
});
await step("home: chat with the host produces a launch", async () => {
  await say(studio, "Describe your token idea…", "a frog wizard who casts spells on the chart");
  await studio.getByRole("button", { name: "Silly and chaotic" }).click();
  await seen(studio.getByRole("link", { name: "Review and launch" }));
  name = await studio.getByRole("heading", { level: 2 }).innerText();
  assert.equal(name, keys ? "Mossy Merlin" : "Frog Wizard");
  await shot("home-chat");
  await studio.getByRole("link", { name: "Review and launch" }).click();
  await page.waitForURL(/\/create\?draft=/);
});
await step("create: the draft and its conversation carry over", async () => {
  await seen(panel.getByText(name, { exact: true }));
  await seen(studio.getByText("a frog wizard who casts spells on the chart"));
  await seen(page.locator('[aria-current="step"]', { hasText: "Review" }));
  await shot("create");
});
await step("create: ask for changes in chat", async () => {
  await studio.getByRole("button", { name: "Make the name shorter" }).click();
  name = keys ? "Merlin" : "Wizard";
  await seen(panel.getByText(name, { exact: true }));
  const story = panel.getByText("Story", { exact: true }).locator("xpath=following-sibling::p");
  const before = await story.innerText();
  await studio.getByRole("button", { name: "Make the story funnier" }).click();
  await page.waitForFunction((n) => [...document.querySelectorAll("p")].some((p) => p.textContent.length > n.length && p.textContent.startsWith(n)), before);
});
await step("create: redraw changes the avatar", async () => {
  const art = panel.getByRole("img").first();
  const before = await art.innerHTML();
  await panel.getByRole("button", { name: "Redraw" }).click();
  await seen(panel.getByRole("button", { name: "Redraw" }));
  if (keys) assert.equal(mock.images.length, 2); else assert.notEqual(await art.innerHTML(), before);
});
await step("create: edit details validates, saves and survives a reload", async () => {
  await panel.getByRole("button", { name: "Edit details" }).click();
  const form = page.getByRole("region", { name: "Edit details" });
  await form.getByLabel("Name").fill("Bog Merlin");
  await form.getByLabel("Ticker").fill("b!");
  await form.getByRole("button", { name: "Save draft" }).click();
  await seen(form.getByText("A ticker is 2 to 10 letters or numbers."));
  await form.getByLabel("Ticker").fill("$bogm");
  await form.getByLabel(/Traits/).fill("Soggy, Wise");
  await form.getByRole("button", { name: "Save draft" }).click();
  [name, ticker] = ["Bog Merlin", "BOGM"];
  await seen(panel.getByText("$BOGM", { exact: true }));
  draftUrl = page.url();
  await page.reload();
  await seen(panel.getByText(name, { exact: true }));
  await seen(panel.getByText("Soggy"));
  if (!keys) await seen(panel.getByText(/^Bog Merlin (began|came|started|was)/)); // The new name reaches the story.
});
await step("create: start over, then reopen the saved draft", async () => {
  await studio.getByRole("button", { name: "Start over" }).click();
  await seen(page.getByText("will appear here once Sprylo has your idea"));
  assert.equal(new URL(page.url()).search, "");
  await page.getByRole("button", { name: `Open the draft of ${name}` }).click();
  await seen(panel.getByText(name, { exact: true }));
});
const launchPanel = page.getByRole("region", { name: "Launch on Pons" });
await step("launch: opens Pons in a new tab and lists everything to copy", async () => {
  const [pons] = await Promise.all([context.waitForEvent("page"), panel.getByRole("link", { name: "Launch on Pons" }).click()]);
  assert.equal(pons.url(), "https://ponsfamily.com/launchpad/create");
  await pons.close();
  await page.bringToFront();
  await launchPanel.getByRole("button", { name: "Copy the name" }).click();
  assert.equal(await clip(), name);
  await launchPanel.getByRole("button", { name: "Copy the ticker" }).click();
  assert.equal(await clip(), ticker);
  await launchPanel.getByRole("button", { name: "Copy the story" }).click();
  assert.ok((await clip()).length > 20);
  const [file] = await Promise.all([page.waitForEvent("download"), launchPanel.getByRole("link", { name: "PNG" }).click()]);
  assert.equal(file.suggestedFilename(), "bog-merlin-avatar.png");
  const meta = await sharp(await file.path()).metadata();
  assert.ok(meta.format === "png" && meta.width === meta.height && meta.width > 900);
  await shot("launch");
});
await step("names: real people, companies and profit promises are refused", async () => {
  const id = new URL(draftUrl).searchParams.get("draft");
  const base0 = { name, ticker, story: "A story.", personality: "Kind.", traits: ["Kind"], category: "animals" };
  for (const bad of [{ name: "Elon Musk" }, { name: "R0binhood Inu" }, { name: "Official Frog" }, { ticker: "SPRYLO" }, { story: "Guaranteed 100x returns for all." }]) {
    const res = await page.request.patch(`${base}/api/drafts/${id}`, { data: { ...base0, ...bad } });
    assert.equal(res.status(), 422, JSON.stringify(bad));
  }
});
let handoff = "";
await step("publish: needs the launch wallet, and offers a link for wallet apps", async () => {
  await launchPanel.getByLabel("Contract address", { exact: true }).fill(GOOD);
  assert.ok(await launchPanel.getByRole("button", { name: "Publish to Explore" }).isDisabled());
  await launchPanel.getByRole("button", { name: "Copy a link to finish there" }).click();
  await seen(launchPanel.getByText(/^Link copied\./));
  handoff = await clip();
  assert.match(handoff, /\/create\?move=[\w-]{20,}$/);
  // Straight to the server without a wallet or a signature.
  mock.onchain = { name, symbol: ticker };
  const id = new URL(draftUrl).searchParams.get("draft");
  const post = (data) => page.request.post(`${base}/api/drafts/${id}/publish`, { data });
  assert.equal((await post({ address: GOOD })).status(), 422);
  assert.ok((await (await post({ address: GOOD, wallet: creator.address })).json()).sign);
  assert.equal((await post({ address: GOOD, wallet: creator.address, signature: await impostor.signMessage({ message: "x" }) })).status(), 403);
});
await step("publish: someone else's wallet can't list the token", async () => {
  const p = await walletPage(context, impostor);
  await p.goto(draftUrl);
  const region = await launchSteps(p);
  await region.getByLabel("Contract address", { exact: true }).fill(GOOD);
  await region.getByRole("button", { name: "Publish to Explore" }).click();
  await seen(region.getByText(/That token was launched by 0x\w+…\w+, but you connected/));
  await p.close();
});
await step("publish: the draft moves to a wallet browser, wrong addresses are refused, and the owner lists it", async () => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  phone.setDefaultTimeout(8000);
  await phone.route(/ponsfamily\.com/, (r) => r.fulfill({ contentType: "text/html", body: "<title>Pons</title>" }));
  const p = await walletPage(phone, creator);
  await p.goto(handoff);
  await shot("handoff", p);
  await p.getByRole("button", { name: "Continue here" }).click();
  await p.waitForURL(/draft=/);
  const region = await launchSteps(p);
  const field = region.getByLabel("Contract address", { exact: true });
  const go = region.getByRole("button", { name: "Publish to Explore" });
  for (const [value, message] of [["0x123", /not a contract address/], [`0x${"9".repeat(40)}`, /no contract at that address/], [OTHER, /That contract is Someone Else/], [`0x1234${"1".padStart(32, "0")}abcd`, /already listed/], [NOT_PONS, /Pons has no record/]]) {
    await field.fill(value); await go.click(); await seen(region.getByText(message));
  }
  await field.fill(GOOD);
  await p.evaluate(() => { window.decline = true; });
  await go.click();
  await seen(region.getByText(/The signature was declined/));
  await shot("publish-phone", p);
  assert.ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await p.evaluate(() => { window.decline = false; });
  await go.click();
  await p.getByRole("link", { name: "Open the token page" }).click();
  await p.waitForURL(/\/token\/bog-merlin$/);
  tokenUrl = p.url();
  await p.goto(handoff);
  await p.getByRole("button", { name: "Continue here" }).click();
  await seen(p.getByText(/already used or has expired/));
  const id = new URL(draftUrl).searchParams.get("draft");
  assert.equal((await phone.request.patch(`${base}/api/drafts/${id}`, { data: {} })).status(), 409); // Published, so locked.
  assert.equal((await page.request.get(`${base}/api/drafts/${id}`)).status(), 404); // It left the first browser.
  await phone.close();
  await page.goto(tokenUrl);
});
await step("token page: details, Pons link and address", async () => {
  await seen(page.getByRole("heading", { level: 1, name }));
  assert.match(await page.getByRole("link", { name: "View on Pons" }).getAttribute("href"), /^https:\/\/ponsfamily\.com\/launchpad\/0x/i);
  await seen(page.getByText("Pons · Robinhood Chain"));
  await page.getByRole("button", { name: "Copy the full address" }).click();
  assert.equal((await clip()).toLowerCase(), GOOD);
  await seen(page.getByRole("heading", { name: "About this agent" }));
  const og = await page.request.get(await page.locator('meta[property="og:image"]').getAttribute("content").then((u) => new URL(u).pathname).then((p) => base + p));
  assert.equal(og.headers()["content-type"], "image/png");
  const card = await sharp(await og.body()).metadata();
  assert.deepEqual([card.width, card.height], [1200, 630]);
  await seen(page.getByText(/the wallet that launched it/));
});
await step("report a token, then review, hide and restore it in admin", async () => {
  await page.getByRole("button", { name: "Report this token" }).click();
  await page.getByLabel("Scam or false promises").check();
  await page.getByLabel("Anything else? (optional)").fill("It copied <b>my</b> frog");
  await page.getByRole("button", { name: "Send report" }).click();
  await seen(page.getByText("Sprylo will review this token."));
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  ctx.setDefaultTimeout(8000);
  const p = await ctx.newPage();
  watch(p);
  const id = "ex-any";
  assert.equal((await p.request.post(`${base}/api/admin`, { data: { id, action: "hide" } })).status(), 401);
  await p.goto(`${base}/admin`);
  assert.equal(await p.getByText("frog").count(), 0);
  await p.getByLabel("Admin password").fill("nope");
  await p.getByRole("button", { name: "Sign in" }).click();
  await seen(p.getByText("That password is not right."));
  await p.getByLabel("Admin password").fill("let-me-moderate");
  await p.getByRole("button", { name: "Sign in" }).click();
  await seen(p.getByText("1 reported token to review."));
  const row = p.getByRole("listitem").first();
  await seen(row.getByText("It copied <b>my</b> frog"));
  await shot("admin", p);
  assert.ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  const item = p.getByRole("listitem", { name });
  await item.getByRole("button", { name: "Hide" }).click();
  await seen(item.getByRole("button", { name: "Show again" }));
  assert.equal((await page.request.get(tokenUrl)).status(), 404);
  await item.getByRole("button", { name: "Show again" }).click();
  await seen(item.getByRole("button", { name: "Hide" }));
  assert.equal((await page.request.get(tokenUrl)).status(), 200);
  await p.getByRole("button", { name: "Sign out" }).click();
  await seen(p.getByLabel("Admin password"));
  await ctx.close();
});
await step("token chat: replies, renders text safely and survives a reload", async () => {
  const chat = page.getByRole("region", { name: `Chat with ${name}` });
  const nasty = "<img src=x onerror=alert(1)> hello";
  await say(chat, `Message ${name}…`, nasty);
  await page.waitForFunction(() => document.querySelectorAll('[role="log"] > div').length >= 3 && !document.querySelector(".animate-blink"));
  await page.reload();
  await seen(chat.getByText(nasty));
  assert.equal(await page.locator('[role="log"] img').count(), 0);
  await shot("token");
});
await step("example token: marked as an example, and its agent chats", async () => {
  await page.goto(`${base}/token/tin-tutor`);
  await seen(page.getByText("This is an example token."));
  const chat = page.getByRole("region", { name: "Chat with Tin Tutor" });
  for (const q of ["What is a wallet?", "Should I buy this?"]) { await say(chat, "Message Tin Tutor…", q); await page.waitForFunction(() => !document.querySelector(".animate-blink")); }
  assert.equal(await page.locator('[role="log"] > div').count(), 5);
});
const cards = () => page.locator("article h3").allInnerTexts();
await step("explore: new token first, featured card, search", async () => {
  await page.goto(`${base}/explore`);
  assert.deepEqual((await cards()).slice(0, 2), ["Pond Wizard", name]);
  assert.equal((await cards()).length, 8);
  await shot("explore");
  const search = page.getByRole("searchbox");
  await search.fill("zoom");
  await page.waitForURL(/q=zoom/);
  assert.deepEqual(await cards(), ["Lil Thruster"]);
  await search.fill("biscuit");
  await page.waitForURL(/q=biscuit/);
  assert.deepEqual(await cards(), ["Sir Biscuit"]);
  await search.fill("zzz");
  await seen(page.getByRole("heading", { name: "Nothing matches “zzz”" }));
  await page.getByRole("link", { name: "See all tokens" }).click();
  await seen(page.getByText("Featured agent"));
  assert.equal(await search.inputValue(), "");
});
await step("explore: every filter, sorting and card buttons", async () => {
  const tab = async (label, url) => { await page.getByRole("navigation", { name: "Filter tokens" }).getByRole("link", { name: label, exact: true }).click(); await page.waitForURL(url); return cards(); };
  assert.deepEqual(await tab("Robots", /robots/), ["Boo Bot", "Tin Tutor"]);
  assert.deepEqual(await tab("Food & drink", /food/), ["Moonbrew"]);
  assert.deepEqual(await tab("Animals", /animals/), [name, "Pond Wizard", "Mochi.exe", "Sir Biscuit"]);
  assert.deepEqual(await tab("Most chatted", /chatted/), ["Tin Tutor", name]);
  assert.deepEqual(await tab("New", /new/), [name]);
  await tab("All", /explore$/);
  await page.getByLabel("Sort by").selectOption("name");
  await page.waitForURL(/sort=name/);
  assert.equal((await cards())[0], name);
  await page.getByRole("button", { name: "Copy the placeholder address of Boo Bot" }).click();
  assert.match(await clip(), /^0x1234\w{32}abcd$/);
  await page.getByRole("link", { name: "Chat with Boo Bot" }).click();
  await page.waitForURL(/token\/boo-bot#chat/);
});
await step("drafts are private to their browser", async () => {
  const id = new URL(draftUrl).searchParams.get("draft");
  const stranger = await browser.newContext();
  assert.equal((await stranger.request.get(`${base}/api/drafts/${id}`)).status(), 404);
  assert.equal((await stranger.request.post(`${base}/api/host/chat`, { data: { draftId: id, message: "hi" } })).status(), 404);
  await stranger.close();
});
await step("search engines and link previews: titles, images, robots, sitemap", async () => {
  await page.goto(`${base}/nope`);
  assert.equal(await page.title(), "Page not found · Sprylo");
  for (const u of ["/", "/explore", "/create"]) {
    await page.goto(base + u);
    assert.match(await page.locator('meta[property="og:image"]').getAttribute("content"), /\/og\.png$/, u);
    assert.equal(await page.locator('meta[name="twitter:card"]').getAttribute("content"), "summary_large_image", u);
  }
  assert.equal((await page.request.get(`${base}/og.png`)).status(), 200);
  assert.match(await (await page.request.get(`${base}/robots.txt`)).text(), /Sitemap: .*\/sitemap\.xml/);
  assert.ok((await (await page.request.get(`${base}/sitemap.xml`)).text()).includes(new URL(tokenUrl).pathname));
});
await step("examples: never tagged new or linked to Pons", async () => {
  await page.goto(`${base}/token/moonbrew`);
  assert.equal(await page.getByRole("link", { name: "View on Pons" }).count(), 0);
  await seen(page.getByRole("link", { name: "Make your own" }));
});
await step("bad input is refused", async () => {
  const post = (url, options) => page.request.post(base + url, options).then((r) => r.status());
  assert.equal(await post("/api/tokens/moonbrew/chat", { data: { message: "x".repeat(501) } }), 400);
  assert.equal(await post("/api/tokens/moonbrew/chat", { data: { message: "  " } }), 400);
  assert.equal(await post("/api/tokens/nope/chat", { data: { message: "hi" } }), 404);
  assert.equal(await post("/api/host/chat", { form: { message: "hi" } }), 415);
  assert.equal(await post("/api/host/chat", { data: { message: "x".repeat(20000) } }), 413);
  assert.equal((await page.goto(`${base}/token/nope`)).status(), 404);
});
await step("wallet: connect, add and switch to Robinhood Chain, disconnect", async () => {
  const p = await context.newPage();
  watch(p);
  await p.addInitScript(() => {
    let chain = "0x1", added = false, allowed = false, on = {};
    window.calls = [];
    const provider = {
      request: async ({ method, params }) => {
        window.calls.push(method);
        if (method === "eth_requestAccounts") allowed = true;
        if (method === "eth_requestAccounts" || method === "eth_accounts") return allowed ? ["0x1111111111111111111111111111111111111111"] : [];
        if (method === "eth_chainId") return chain;
        if (method === "wallet_switchEthereumChain" && !added) throw Object.assign(new Error("Unknown chain"), { code: 4902 });
        if (method === "wallet_addEthereumChain") { added = true; window.added = params[0]; chain = params[0].chainId; on.chainChanged?.(chain); }
        return null;
      },
      on: (e, f) => { on[e] = f; }, removeListener: () => {},
    };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "350670db-19fa-4704-a166-e52e178b59d2", name: "Test Wallet", rdns: "dev.test", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>" }, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });
  await p.goto(`${base}/how-it-works`);
  await p.getByRole("button", { name: "Connect wallet" }).click();
  await p.getByRole("button", { name: "Test Wallet" }).click();
  await seen(p.getByText("Connected to Robinhood Chain."));
  assert.equal(await p.evaluate(() => window.added.chainId), "0x1237");
  await shot("wallet", p);
  await p.getByRole("button", { name: "Disconnect" }).click();
  await seen(p.getByRole("button", { name: "Connect wallet" }));
  await p.close();
});
await step("how it works: a home page section, reached from the menu and the old address", async () => {
  // The title must sit below the sticky header, near the top of the window.
  const landed = (p) => p.waitForFunction(() => { const y = document.getElementById("how-title").getBoundingClientRect().top; return y > 75 && y < 300; });
  await page.goto(`${base}/explore`);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "How it works" }).click();
  await page.waitForURL(`${base}/#how-it-works`);
  await landed(page);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "How it works" }).click();
  await landed(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" }).click();
  await page.waitForFunction(() => scrollY === 0);
  await page.goto(`${base}/how-it-works`);
  assert.equal(page.url(), `${base}/#how-it-works`);
  await landed(page);
  await page.getByText("Do I need a wallet?").click();
  await seen(page.getByText("Not to browse, chat or design a token."));
  await page.getByText("What is $SPRYLO?").click();
  await seen(page.getByText("It has not launched yet."));
  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const p = await phone.newPage();
  await p.goto(base);
  await p.getByRole("button", { name: "Open menu" }).click();
  await p.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "How it works" }).click();
  await landed(p);
  await phone.close();
});
await step("no wallet installed: explains what to do", async () => {
  await page.goto(`${base}/how-it-works`);
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await seen(page.getByText("No wallet was found in this browser."));
});
await step("phone: no sideways scroll, menu works", async () => {
  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const p = await phone.newPage();
  watch(p);
  for (const u of ["/", "/explore", "/create", "/how-it-works", "/token/pond-wizard", "/terms", "/privacy", new URL(tokenUrl).pathname]) {
    await p.goto(base + u);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(wide <= 360, `${u} is ${wide}px wide`);
    await shot(`phone${u.replace(/\W+/g, "-")}`, p);
  }
  await p.getByRole("button", { name: "Open menu" }).click();
  await p.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Explore" }).click();
  await p.waitForURL(/explore/);
  await phone.close();
});
if (keys) {
  await step("AI requests: right shape, and the key stays on the server", async () => {
    const host = mock.ai.find((r) => r.body.output_config.format).body;
    const props = JSON.stringify(host.output_config.format.schema);
    for (const k of ["name", "ticker", "story", "category", "personality_traits", "avatar_description"]) assert.ok(props.includes(`"${k}"`), k);
    const agent = mock.ai.find((r) => !r.body.output_config.format).body;
    assert.ok(agent.system.includes(name) && agent.system.includes("Soggy"));
    for (const r of mock.ai) { assert.equal(r.key, `Bearer ${SECRET}`); assert.match(r.beta ?? "", /server-side-fallback/); }
    assert.ok(mock.images[0].prompt.includes("violet hat"));
    const files = readdirSync(path.join(root, ".next/static"), { recursive: true }).map((f) => path.join(root, ".next/static", f)).filter((f) => statSync(f).isFile());
    for (const f of files) assert.ok(!/ANTHROPIC_|IMAGE_API|You are Sprylo, the friendly/.test(readFileSync(f, "latin1")), f);
    assert.ok(!(await (await fetch(`${base}/create`)).text()).includes(SECRET));
  });
  await step("AI outage: shows an error and gives the text back", async () => {
    mock.failAi = true;
    await page.goto(`${base}/token/moonbrew`);
    const chat = page.getByRole("region", { name: "Chat with Moonbrew" });
    await say(chat, "Message Moonbrew…", "are you there?");
    await seen(chat.getByText("The AI service had a problem."));
    await page.waitForFunction(() => document.querySelector('input[maxlength="500"]').value === "are you there?");
    mock.failAi = false;
  });
}
await step("private preview: everything is hidden until the password is entered", async () => {
  const lockedPort = port + 2;
  const site = `http://localhost:${lockedPort}`;
  const server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", String(lockedPort)],
    { cwd: root, env: { ...env, PORT: String(lockedPort), PREVIEW_PASSWORD_SHA256: createHash("sha256").update("open-sesame").digest("hex") }, stdio: "ignore" });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  try {
    for (let i = 0; i < 60 && !(await fetch(`${site}/api/status`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
    const p = await ctx.newPage();
    watch(p);
    for (const u of ["/", "/explore", "/create", "/how-it-works", "/token/moonbrew", "/admin", "/terms", "/nope", "/explore?_rsc=1"]) {
      const res = await p.request.get(site + u, { headers: u.includes("_rsc") ? { RSC: "1" } : {} });
      const text = await res.text();
      assert.ok(text.includes("Team access") && !/Moonbrew|Pond Wizard/.test(text), u);
    }
    for (const u of ["/api/tokens", "/api/tokens/moonbrew/avatar", "/api/tokens/moonbrew/card", "/api/drafts", "/api/admin"]) assert.equal((await p.request.get(site + u)).status(), 401, u);
    assert.equal((await p.request.post(`${site}/api/host/chat`, { data: { message: "hi" } })).status(), 401);
    await p.goto(site);
    assert.match(await p.locator('meta[property="og:image"]').getAttribute("content"), /\/og\.png$/);
    assert.equal((await p.request.get(`${site}/og.png`)).headers()["content-type"], "image/png");
    assert.ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);
    await shot("locked-phone", p);
    await p.getByText("Team access").click();
    await p.getByLabel("Password").fill("wrong");
    await p.getByRole("button", { name: "Enter" }).click();
    await seen(p.getByText("That password is not right."));
    await p.getByLabel("Password").fill("open-sesame");
    await p.getByRole("button", { name: "Enter" }).click();
    await seen(p.getByRole("heading", { level: 1, name: /Launch a token/ }));
    await p.goto(`${site}/token/moonbrew`);
    await seen(p.getByRole("region", { name: "Chat with Moonbrew" }));
  } finally {
    await ctx.close();
    server.kill();
  }
});
await step("rate limit: chat stops with a wait time", async () => {
  let res;
  for (let i = 0; i < 27; i++) { res = await page.request.post(`${base}/api/tokens/moonbrew/chat`, { data: { message: "hi" } }); if (res.status() === 429) break; }
  assert.equal(res.status(), 429);
  assert.ok(Number(res.headers()["retry-after"]) > 0);
  await page.goto(`${base}/token/moonbrew`);
  const chat = page.getByRole("region", { name: "Chat with Moonbrew" });
  await say(chat, "Message Moonbrew…", "one more");
  await seen(chat.getByText(/That's a lot of requests/));
});
await step("no script errors on any page", async () => assert.deepEqual(problems, []));

await browser.close();
app.kill();
mockServer.close();
if (failed) { console.log(`\n${failed} failed.\nServer log (end):\n${log.slice(-1500)}`); process.exit(1); }
console.log("\nAll passed.");
process.exit(0);
