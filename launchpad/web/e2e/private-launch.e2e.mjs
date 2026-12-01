/**
 * Browser end-to-end test of the full private launch, against:
 *   - anvil forking Elysium mainnet (FORK_RPC, default http://127.0.0.1:8545) with the protocol deployed,
 *   - the real relayer (RELAYER_URL, default http://127.0.0.1:8787),
 *   - this app built with that deployment (APP_URL, default http://127.0.0.1:3100).
 * The "wallet" is an EIP-1193 provider injected into the page that forwards to anvil with an
 * impersonated, freshly generated address (no well-known keys: those carry sweeper delegations on Elysium).
 * Usage: node e2e/private-launch.e2e.mjs [screenshotDir]
 */
import { createRequire } from "node:module";
// Playwright is pre-installed globally in CI images; resolve it through require so NODE_PATH applies.
const { chromium } = createRequire(import.meta.url)("playwright");
import { createPublicClient, encodeFunctionData, http, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const RPC = process.env.FORK_RPC ?? "http://127.0.0.1:8545";
const APP = process.env.APP_URL ?? "http://127.0.0.1:3100";
const SHOTS = process.argv[2];
const dep = JSON.parse(readFileSync(new URL("../../contracts/deployments/99901.local.json", import.meta.url), "utf8"));
const pub = createPublicClient({ transport: http(RPC) });
const rpc = (method, params = []) => fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json()).then((j) => { if (j.error) throw new Error(JSON.stringify(j.error)); return j.result; });

function assert(c, m) { if (!c) throw new Error("ASSERTION FAILED: " + m); console.log("  ✓", m); }

async function impersonate(addr) {
  await rpc("anvil_setBalance", [addr, "0x3635C9ADC5DEA00000"]);
  await rpc("anvil_impersonateAccount", [addr]);
}

const user = privateKeyToAccount(generatePrivateKey()).address;
await impersonate(user);
const pool = dep.pools[1];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
await ctx.addInitScript(({ rpcUrl, account }) => {
  const listeners = {};
  const provider = {
    isMetaMask: false,
    async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [account];
      if (method === "eth_chainId") return "0x1863d";
      if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
      const r = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params: params ?? [] }) }).then((x) => x.json());
      if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; }
      return r.result;
    },
    on(ev, fn) { (listeners[ev] ??= []).push(fn); },
    removeListener(ev, fn) { listeners[ev] = (listeners[ev] ?? []).filter((f) => f !== fn); },
  };
  window.ethereum = provider;
  const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "e2e-wallet", name: "E2E Wallet", icon: "", rdns: "test.e2e" }, provider }) }));
  window.addEventListener("eip6963:requestProvider", announce);
  announce();
}, { rpcUrl: RPC, account: user });

const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// Client-side navigation keeps the unlocked vault in memory (a full reload re-locks it by design).
const nav = (label) => page.locator("header nav").getByRole("link", { name: label, exact: true }).click();
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

console.log("1. Landing + connect wallet");
await page.goto(APP + "/");
await page.getByRole("button", { name: "Connect wallet" }).click();
await page.getByText(user.slice(0, 6)).first().waitFor();
assert(true, "wallet connected via EIP-6963");
await page.waitForTimeout(800);
await shot("01-landing");

console.log("2. Fund: create vault, generate note, deposit");
await page.goto(APP + "/fund");
await page.getByLabel("Passphrase", { exact: true }).fill("correct horse battery staple");
await page.getByLabel("Confirm passphrase").fill("correct horse battery staple");
await page.getByRole("button", { name: "Create vault" }).click();
await page.getByText("1 · Choose a note size").waitFor();
await page.getByRole("button", { name: /Generate .* note/ }).click();
const noteText = await page.locator("text=nocturne-note-v1:").first().innerText();
assert(noteText.startsWith("nocturne-note-v1:99901:"), "note generated in browser");
await page.getByRole("button", { name: "Copy", exact: true }).click();
await shot("02-fund");
await page.getByRole("button", { name: /^Deposit / }).click();
await page.getByText("Generate 10 HYPE note").waitFor({ timeout: 60_000 });
assert(true, "deposit confirmed on fork");

// Other users deposit afterwards: grows the anonymity set.
for (let i = 0; i < 3; i++) {
  const other = privateKeyToAccount(generatePrivateKey()).address;
  await impersonate(other);
  const c = BigInt("0x" + Buffer.from(crypto.getRandomValues(new Uint8Array(30))).toString("hex"));
  const data = encodeFunctionData({ abi: parseAbi(["function deposit(uint256)"]), args: [c] });
  const h = await rpc("eth_sendTransaction", [{ from: other, to: pool, value: "0x8AC7230489E80000", data }]);
  await pub.waitForTransactionReceipt({ hash: h });
}
await rpc("evm_increaseTime", [26 * 3600]);
await rpc("evm_mine", []);
await page.reload();
await page.getByLabel("Passphrase", { exact: true }).fill("correct horse battery staple");
await page.getByRole("button", { name: "Unlock" }).click();
await page.getByText("Your notes").waitFor();
await page.getByText(/later deposits/).first().waitFor({ timeout: 30_000 });
await shot("03-fund-notes");

console.log("3. Create private launch");
await nav("Create");
await page.getByLabel("Name").fill("Quiet Harbor");
await page.getByLabel("Symbol").fill("HRBR");
await page.getByRole("button", { name: "Continue" }).click();
await page.getByText("Funding note").waitFor();
await page.waitForTimeout(1500); // relayer quote
await shot("04-create-bond");
await page.getByRole("button", { name: "Continue" }).click();
await page.getByRole("button", { name: "Create identity" }).click();
await page.getByRole("button", { name: "Continue" }).click();
await page.getByText("Privacy check").waitFor();
await shot("05-create-review");
await page.getByRole("button", { name: "Authorize deployment" }).click();
const t0 = Date.now();
await page.getByRole("button", { name: "Sign, prove and deploy" }).click();
await page.getByRole("button", { name: "View public launch page" }).waitFor({ timeout: 180_000 });
assert(true, `proof generated in browser and launch confirmed via relayer (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
await shot("06-create-done");

console.log("4. Public launch page");
await page.getByRole("button", { name: "View public launch page" }).click();
await page.getByRole("heading", { name: "Quiet Harbor" }).waitFor();
await page.getByText("Submitted by a relayer, not by the identity or payout").waitFor();
await page.waitForTimeout(1500);
const html = await page.content();
assert(!html.toLowerCase().includes(user.slice(2).toLowerCase()), "funding wallet address does not appear on the public launch page");
assert(html.includes("Bond locked"), "bond shown as locked");
await shot("07-launch-detail");

const launchUrl = page.url();
console.log("5. Buy on the launch pool");
await page.getByPlaceholder("0.0").fill("0.5");
await page.getByRole("button", { name: "Buy HRBR" }).waitFor();
await page.waitForTimeout(800);
await page.getByRole("button", { name: "Buy HRBR" }).click();
await page.getByText("Swap confirmed").waitFor({ timeout: 60_000 });
assert(true, "swap executed");

console.log("6. Other pages");
for (const [path, name, text] of [["Discover", "08-discover", "Quiet Harbor"], ["Dashboard", "09-dashboard", "Launches by this identity"], ["Bonds", "10-bond", "Protocol rules"], ["History", "11-history", "Protocol events"], ["Privacy settings", "12-privacy", "Local vault"], ["Docs", "13-docs", "Deanonymization vectors"]]) {
  if (path === "Privacy settings") await page.locator("footer").getByRole("link", { name: path }).click();
  else await nav(path);
  await page.getByText(text).first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1200);
  await shot(name);
  assert(true, `${path} renders`);
}

console.log("7. Mobile layout");
await page.setViewportSize({ width: 390, height: 844 });
for (const [path, name] of [["/", "m-landing"], ["/create", "m-create"], ["/launches", "m-discover"]]) {
  await page.goto(APP + path);
  await page.waitForTimeout(1200);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 0, `${path} has no horizontal overflow at 390px`);
  await shot(name);
}

assert(errors.length === 0, `no uncaught page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
console.log("E2E PASSED");
