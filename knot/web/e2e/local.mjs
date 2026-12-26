// End-to-end check against the local chain. Needs ./dev.sh running with no knots created yet.
// The chain is put back to its earlier state afterwards.
// A minimal EIP-1193 wallet is injected; it forwards to anvil, whose accounts are unlocked.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const site = process.env.SITE ?? "http://localhost:5173";
const rpc = "http://127.0.0.1:8545";
const shots = process.env.SHOTS;
const env = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const [tokenA, tokenB] = env.match(/VITE_LOCAL_TOKENS=(.*)/)[1].split(",");

const rpcCall = (method, params = []) =>
  fetch(rpc, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }).then((r) => r.json()).then((r) => r.result);
const snapshot = await rpcCall("evm_snapshot");
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
await context.addInitScript((rpc) => {
  let chainId = "0x1"; // start on the wrong chain, so switching gets exercised
  let connected = false;
  const listeners = {};
  window.rejectNext = false;
  window.ethereum = {
    on: (e, f) => (listeners[e] ??= []).push(f),
    removeListener: (e, f) => (listeners[e] = (listeners[e] ?? []).filter((x) => x !== f)),
    async request({ method, params }) {
      if (method === "eth_requestAccounts") connected = true;
      if (method === "eth_accounts" && !connected) return [];
      if (method === "eth_chainId") return chainId;
      if (method === "wallet_requestPermissions") { connected = true; return [{ parentCapability: "eth_accounts" }]; }
      if (method === "wallet_switchEthereumChain") {
        chainId = params[0].chainId;
        (listeners.chainChanged ?? []).forEach((f) => f(chainId));
        return null;
      }
      if (method === "eth_sendTransaction" && window.rejectNext) {
        window.rejectNext = false;
        throw Object.assign(new Error("User rejected the request."), { code: 4001 });
      }
      const m = method === "eth_requestAccounts" ? "eth_accounts" : method;
      const r = await fetch(rpc, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: params ?? [] }),
      }).then((x) => x.json());
      if (r.error) throw Object.assign(new Error(r.error.message), r.error);
      return m === "eth_accounts" ? [r.result[0]] : r.result;
    },
  };
}, rpc);

const page = await context.newPage();
page.setDefaultTimeout(8_000);
const problems = [];
page.on("pageerror", (e) => problems.push(e.message));
const shot = (name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const step = (name) => console.log("ok -", name);
const confirmed = async (scope = page) => {
  const box = scope.locator("[data-tx=success], [data-tx=error]");
  await box.waitFor();
  assert.equal(await box.getAttribute("data-tx"), "success", await box.innerText());
};

try {
  await page.goto(site);
  await page.getByRole("heading", { name: "Tie two pools together" }).waitFor();
  await page.getByText("0 knots live on Local chain").waitFor();
  await page.getByLabel("Swap size").fill("50");
  await page.getByLabel("Fee share").fill("40");
  await page.getByText("0.06 ETH").waitFor(); // 50 ETH * 0.30% * 40%
  await page.waitForTimeout(3500); // let the knot tie itself
  await shot("0-home");
  step("landing page and calculator");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Knots" }).click();
  await page.getByText("No knots yet.").waitFor();
  await shot("1-empty");
  step("empty list");

  await page.getByRole("link", { name: "Create the first one" }).click();
  await page.getByLabel("Token A", { exact: true }).fill(tokenA);
  await page.getByLabel("Token B", { exact: true }).fill(tokenA);
  await page.getByText("Token A and token B must be different.").waitFor();
  await page.getByLabel("Token B", { exact: true }).fill("0x00000000000000000000000000000000000000aa");
  await page.getByText("There is no contract at this address").waitFor();
  await page.getByLabel("Token B", { exact: true }).fill(tokenB);
  await page.getByText("TSTB (Local Test B), 6 decimals").waitFor();
  await page.getByLabel("Fee share, %").fill("51");
  await page.getByText("Enter a whole number from 1 to 50.").waitFor();
  await page.getByLabel("Fee share, %").fill("20");
  await page.getByLabel("Opening price of pool A").fill("1000");
  await page.getByLabel("Opening price of pool B").fill("3000");
  await page.getByText("0.0006 ETH buys TSTB for pool B").waitFor();
  step("form validation and preview");

  await page.locator("header").getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Disconnect" }).waitFor();
  assert.equal(await page.evaluate(() => window.ethereum.request({ method: "eth_chainId" })), "0x7a69", "connecting switches chain");
  // The user then moves to another network in their wallet.
  await page.evaluate(() => window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x1" }] }));
  await page.locator("form").getByRole("button", { name: "Switch to Local chain" }).click();
  step("connect and switch network");

  await page.evaluate(() => (window.rejectNext = true));
  await page.getByRole("button", { name: "Deploy knot" }).click();
  await page.getByText("You rejected the request in your wallet.").waitFor();
  step("wallet rejection is shown");
  await page.getByRole("button", { name: "Deploy knot" }).click();
  await confirmed();
  await shot("2-created");
  step("knot deployed");

  await page.getByRole("link", { name: "Open the knot and add liquidity" }).click();
  await page.getByText("No fees have crossed yet.").waitFor();
  for (const [name, amount] of [["pool A", "50"], ["pool B", "20"]]) {
    const panel = page.getByRole("region", { name: `Liquidity for ${name}` });
    await panel.getByLabel("ETH amount").fill(amount);
    await panel.getByRole("button", { name: "Add liquidity" }).click();
    await confirmed(panel);
  }
  step("liquidity added to both pools");

  await page.getByRole("link", { name: "Swap through this knot" }).click();
  await page.getByLabel("You pay, ETH").fill("999999");
  await page.getByText("Not enough ETH.").waitFor();
  await page.getByLabel("You pay, ETH").fill("1");
  await page.getByText("20% of the fee = 0.0006 ETH").waitFor();
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await confirmed();
  const crossing = await page.getByTestId("crossing").innerText();
  assert.match(crossing, /0\.0006 ETH of your swap fee crossed.*1\.79\d* TSTB/s);
  await shot("3-swapped");
  step("buy crosses a fee");

  await page.getByRole("button", { name: "Reverse" }).click();
  await page.getByLabel("You pay, TSTA").fill("500");
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await confirmed();
  assert.match(await page.getByTestId("crossing").innerText(), /of your swap fee crossed/);
  step("sell crosses a fee");

  for (let i = 0; i < 10; i++) { // enough events to need a second page of history
    await page.getByLabel("You pay, TSTA").fill("10");
    await page.getByRole("button", { name: "Swap", exact: true }).click();
    await page.getByLabel("You pay, TSTA").and(page.locator('[value=""]')).waitFor();
    await confirmed();
  }
  await page.getByRole("link", { name: "See the knot" }).click();
  await page.getByText("in 12 swaps").waitFor();
  await page.getByText("in 12 crossings").waitFor();
  const rows = page.locator("table tbody tr");
  await rows.nth(9).waitFor();
  assert.equal(await rows.count(), 10);
  await page.getByRole("button", { name: "Show older" }).click();
  await rows.nth(11).waitFor();
  assert.equal(await rows.count(), 12);
  assert.match(await rows.last().innerText(), /1 ETH\s+0\.0006 ETH/);
  await shot("4-detail");
  step("history comes from events, with paging");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My liquidity" }).click();
  await page.locator(".position").nth(1).waitFor();
  assert.equal(await page.locator(".position").count(), 2);
  await shot("4b-positions");
  await page.locator(".position", { hasText: "TSTA" }).click();
  step("my liquidity lists both pools");

  const panel = page.getByRole("region", { name: "Liquidity for pool A" });
  await panel.getByRole("button", { name: "Remove all of mine" }).click();
  await confirmed(panel);
  step("liquidity removed");

  await page.getByRole("link", { name: "Swap through this knot" }).click();
  await page.getByText("Pool A has no liquidity").waitFor();
  await page.getByLabel("You pay, ETH").fill("1");
  await page.getByText("does not have enough liquidity").waitFor();
  step("empty pool is reported");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Knots" }).click();
  await page.getByText("1 live").waitFor();
  await shot("5-list");
  await page.goto(`${site}/knots/${tokenA}`);
  await page.getByText("No knot from this factory exists").waitFor();
  step("list, and unknown knot address");

  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of ["/", "/knots", "/create", "/swap", "/positions", "/how-it-works", "/faq", "/contracts"]) {
    await page.goto(site + path);
    await page.locator("h1").waitFor();
    await page.waitForTimeout(500);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, `${path} is ${over}px too wide on a phone`);
    if (path === "/") await page.waitForTimeout(3000);
    await shot(`phone${path.replace("/", "-")}`);
  }
  step("fits a phone");
  assert.deepEqual(problems, []);
  console.log("All checks passed.");
} catch (e) {
  await shot("failure");
  throw e;
} finally {
  await browser.close();
  await rpcCall("evm_revert", [snapshot]);
}
