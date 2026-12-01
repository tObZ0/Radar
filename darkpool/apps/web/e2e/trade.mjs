// Browser E2E against the local stack (scripts/dev-local.sh + `next start`):
// two wallets connect, deposit via the UI, unlock, submit private orders, get matched, and see "filled".
import { createRequire } from "node:module";
import { createPublicClient, http, parseAbi } from "viem";
import { installWallet } from "./wallet.mjs";
import { readFileSync, mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const WEB = process.env.WEB_URL ?? "http://127.0.0.1:3100";
const OUT = process.env.SHOTS ?? "e2e/screens";
mkdirSync(OUT, { recursive: true });
const dep = JSON.parse(readFileSync(new URL("../../../contracts/deployments/31337.json", import.meta.url), "utf8"));
const client = createPublicClient({ transport: http("http://127.0.0.1:8545") });
const vaultAbi = parseAbi(["function balanceOf(address,address) view returns (uint256)"]);

const ALICE = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const BOB = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";

const log = (...a) => console.log("[e2e]", ...a);
const browser = await chromium.launch();

async function session(pk, label) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => log(label, "pageerror:", e.message.slice(0, 160)));
  const w = await installWallet(page, pk);
  await page.goto(`${WEB}/trade`, { waitUntil: "networkidle" });
  // Injected wallets that already expose accounts auto-connect; otherwise connect through RainbowKit.
  const account = page.getByRole("banner").getByRole("button", { name: /0x/i }).first();
  await page.waitForTimeout(1500);
  if (!(await account.isVisible())) {
    await page.getByRole("button", { name: /^connect( wallet)?$/i }).first().click();
    await page.getByRole("dialog").getByText(/darkpool test wallet|browser wallet|injected/i).first().click();
  }
  await account.waitFor({ timeout: 20_000 });
  log(label, "connected", w.account.address);
  return { ctx, page, w };
}

async function waitTx(w, n) {
  while (w.sent.length < n) await new Promise((r) => setTimeout(r, 200));
  const r = await client.waitForTransactionReceipt({ hash: w.sent[n - 1] });
  if (r.status !== "success") throw new Error("tx reverted");
}

async function deposit(s, asset, amount) {
  const p = s.page;
  const panel = p.locator("section", { hasText: "Balances" }).first();
  await panel.getByRole("tab", { name: "Deposit" }).click();
  await panel.getByRole("button", { name: asset, exact: true }).click();
  await panel.locator('input[name="vault-deposit"]').fill(amount);
  let btn = panel.getByRole("button", { name: new RegExp(`^(approve|deposit) ${asset}$`, "i") });
  if (/approve/i.test(await btn.innerText())) {
    const n = s.w.sent.length + 1;
    await btn.click();
    await waitTx(s.w, n);
    await p.waitForTimeout(1500);
    btn = panel.getByRole("button", { name: new RegExp(`^deposit ${asset}$`, "i") });
    await btn.waitFor();
  }
  const n = s.w.sent.length + 1;
  await btn.click();
  await waitTx(s.w, n);
  log("deposited", amount, asset);
}

async function unlockAndOrder(s, side, size, price) {
  const p = s.page;
  const form = p.locator("section", { hasText: "Private order" }).first();
  await form.getByRole("button", { name: /sign to unlock/i }).click();
  await form.getByRole("tab", { name: new RegExp(`^${side} WHYPE$`, "i") }).waitFor({ timeout: 15_000 });
  await form.getByRole("tab", { name: new RegExp(`^${side} WHYPE$`, "i") }).click();
  await form.locator('input[name="size"]').fill(size);
  await form.locator('input[name="price"]').fill(price);
  await form.getByRole("button", { name: /sign & submit privately/i }).click();
  await form.getByText(/encrypted order submitted/i).waitFor({ timeout: 20_000 });
  log("order submitted", side, size, "@", price);
}

// Fund bob with mock USDC (DEV-MOCK token has a public mint).
const { createWalletClient } = await import("viem");
const { privateKeyToAccount } = await import("viem/accounts");
const bobAcct = privateKeyToAccount(BOB);
const minter = createWalletClient({ account: bobAcct, chain: { id: 31337, name: "l", nativeCurrency: { name: "H", symbol: "H", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } } }, transport: http("http://127.0.0.1:8545") });
await client.waitForTransactionReceipt({ hash: await minter.writeContract({ address: dep.usdc, abi: parseAbi(["function mint(address,uint256)"]), functionName: "mint", args: [bobAcct.address, 5_000_000_000n] }) });

const aliceAddr = privateKeyToAccount(ALICE).address;
const vbal = (u, t) => client.readContract({ address: dep.vault, abi: vaultAbi, functionName: "balanceOf", args: [u, t], blockTag: "latest" });
const alice = await session(ALICE, "alice");
const bob = await session(BOB, "bob");

await deposit(alice, "HYPE", "25");
await deposit(bob, "USDC", "1000");

await alice.page.screenshot({ path: `${OUT}/trade-before.png`, fullPage: true });

const filledCount = (s) => s.page.locator("tbody").getByText(/^filled$/i).count();
const a0 = await vbal(aliceAddr, dep.usdc);
const b0 = await vbal(bobAcct.address, dep.whype);
log("block before orders", (await client.getBlockNumber({ cacheTime: 0 })).toString());
await unlockAndOrder(alice, "sell", "10", "39");
await unlockAndOrder(bob, "buy", "10", "41");
const before = { alice: await filledCount(alice), bob: await filledCount(bob) };

// Wait for the encrypted status to decrypt to "filled" in both browsers.
for (const [s, label] of [[alice, "alice"], [bob, "bob"]]) {
  const t0 = Date.now();
  while ((await filledCount(s)) <= before[label]) {
    if (Date.now() - t0 > 45_000) throw new Error(`${label}: order never reached filled`);
    await s.page.waitForTimeout(500);
  }
  log(label, "sees FILLED");
}
log("block after fill", (await client.getBlockNumber({ cacheTime: 0 })).toString());
const aUsdc = (await vbal(aliceAddr, dep.usdc)) - a0;
const bWhype = (await vbal(bobAcct.address, dep.whype)) - b0;
log("on-chain vault deltas: alice +USDC", aUsdc.toString(), "bob +WHYPE", bWhype.toString());
if (aUsdc !== 400_000_000n || bWhype !== 10n ** 19n) throw new Error("unexpected settlement amounts");

await alice.page.waitForTimeout(6000); // let the indexer + chart catch up
await alice.page.screenshot({ path: `${OUT}/trade-after.png`, fullPage: true });

// Tour every page (desktop) and key pages on mobile.
for (const path of ["/", "/order", "/markets", "/pools", "/otc", "/portfolio", "/orders", "/stats", "/docs"]) {
  await alice.page.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
  await alice.page.waitForTimeout(1200);
  await alice.page.screenshot({ path: `${OUT}/page${path === "/" ? "-landing" : path.replace("/", "-")}.png`, fullPage: true });
}
const mctx = await browser.newContext({ ...require("playwright").devices["iPhone 13"] });
const m = await mctx.newPage();
for (const path of ["/", "/trade"]) {
  await m.goto(`${WEB}${path}`, { waitUntil: "networkidle" });
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  log("mobile", path, "horizontal overflow px:", overflow);
  await m.screenshot({ path: `${OUT}/mobile${path === "/" ? "-landing" : path.replace("/", "-")}.png`, fullPage: true });
}
await browser.close();
log("PASS");
