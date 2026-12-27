// The same journey against real contracts on a local chain, through an injected wallet.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { app, freshDb, start, stopAll, waitFor } from "./serve.mjs";
import { buy, done, fillLaunch, get, issue, journey, playwright, sell, step, watchErrors } from "./flows.mjs";
console.log("Chain mode");
const RPC = "http://127.0.0.1:8599";
const rpc = async (method, params = []) => { const j = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };
start("node", ["node_modules/@foundry-rs/anvil/bin.mjs", "--port", "8599", "--chain-id", "31337", "--hardfork", "cancun", "--gas-limit", "100000000", "--silent"]);
await waitFor(() => rpc("eth_chainId"), "the local chain");
const env = { CHAIN_MODE: "chain", DEPLOYMENT: "e2e", DEPLOYMENT_NAME: "e2e", RPC_URL: RPC, PUBLIC_RPC_URL: RPC, PERMIT_SIGNING_SEED: `0x${randomBytes(32).toString("hex")}`, DEPLOYER_PRIVATE_KEY: "", ANTHROPIC_API_KEY: "" };
const run = (args, extra = {}) => { const r = spawnSync("node_modules/.bin/tsx", args, { env: { ...process.env, ...env, ...extra }, encoding: "utf8", timeout: 60_000 }); if (r.status !== 0) throw new Error(`${args.join(" ")}\n${r.stdout}${r.stderr}`); return r.stdout; };
await step("deploy every contract with the deploy script", async () => assert.match(run(["scripts/deploy.ts"]), /Deploying the Solidity verifier[^]*Wrote deployments\/e2e\.json/));
const accounts = await rpc("eth_accounts");
const a = await app(3412, { ...env, DATABASE_URL: freshDb("e2e-chain") });
const browser = await playwright().chromium.launch();

/** A minimal EIP-1193 wallet that forwards to the local chain. It starts on the wrong network. */
async function open(account, okx) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.addInitScript(({ account, RPC, okx }) => {
    const on = {}; let chain = "0x1", id = 0, allowed = false;
    if (sessionStorage.getItem("allowed")) { allowed = true; chain = "0x7a69"; }
    const provider = {
      isMetaMask: !okx, on: (e, f) => { (on[e] ??= []).push(f); }, removeListener: (e, f) => { on[e] = (on[e] ?? []).filter((x) => x !== f); },
      async request({ method, params }) {
        if (method === "eth_requestAccounts") { allowed = true; sessionStorage.setItem("allowed", "1"); }
        if (method === "eth_requestAccounts" || method === "eth_accounts") return allowed ? [account] : [];
        if (method === "eth_chainId") return chain;
        if (method === "wallet_switchEthereumChain") { chain = params[0].chainId; (on.chainChanged ?? []).forEach((f) => f(chain)); return null; }
        if (method.startsWith("wallet_")) throw Object.assign(new Error("Unsupported"), { code: 4200 });
        const j = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) })).json();
        if (j.error) throw Object.assign(new Error(j.error.message), j.error); return j.result;
      },
    };
    const name = okx ? "OKX Wallet" : "MetaMask";
    if (okx) window.okxwallet = provider; else window.ethereum = provider;
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: crypto.randomUUID?.() ?? "1", name, icon: "data:image/svg+xml,<svg/>", rdns: okx ? "com.okex.wallet" : "io.metamask" }, provider }) }));
    if (!okx) { window.addEventListener("eip6963:requestProvider", announce); announce(); } // the OKX case tests the un-announced fallback
  }, { account, RPC, okx });
  return [page, watchErrors(page), async () => {
    await page.getByRole("banner").getByRole("button", { name: "Connect wallet" }).click();
    await page.getByRole("dialog").getByRole("button", { name: okx ? /^OKX Wallet/ : /^MetaMask/ }).click();
    await page.getByText("Your wallet is on another network.").waitFor();
    await page.getByRole("button", { name: "Switch to Local chain" }).click();
    await page.getByText("Your wallet is on another network.").waitFor({ state: "detached" });
  }];
}
let token;
const main = async () => { const [page, errors, connect] = await open(accounts[1], false); token = await journey(page, a.url, { connect, demo: false }); assert.deepEqual(errors, []); };
const stock = async () => {
  const [page, errors, connect] = await open(accounts[2], true);
  await page.goto(`${a.url}/create`); await connect();
  await step("OKX Wallet: Fair Launch priced in a test xStock", async () => {
    await fillLaunch(page, { type: "Fair Launch", name: "Commons Press", symbol: "CMNS", limit: 200, quote: "TSLAx" }); await issue(page);
    await page.getByRole("button", { name: "Get test TSLAx" }).click(); await done(page, /^Added 100 test TSLAx/);
    await buy(page, 40); await sell(page, "50%");
  });
  const t = await get(page, `/api/tokens/${page.url().split("/").pop()}`);
  assert.equal(BigInt(t.state.sold), 20n * 500_000n * 10n ** 18n); assert.equal(t.quote, "TSLAx");
  assert.deepEqual(errors, []);
};
const results = await Promise.allSettled([main(), stock()]);
if (results.every((r) => r.status === "fulfilled")) results.push(...await Promise.allSettled([step("the standalone indexer rebuilds the same state in a new database", async () => {
  const db = freshDb("e2e-index"); run(["--conditions=react-server", "scripts/indexer.ts", "--once"], { DATABASE_URL: db });
  const { DatabaseSync } = await import("node:sqlite");
  const read = (f) => { const d = new DatabaseSync(f); const r = JSON.stringify([d.prepare("select address, raised, sold, graduated, pool_quote, pool_token, dividends_paid, creator_fees_total from tokens order by address").all(), d.prepare("select token, account, balance from holders where balance != '0' order by token, account").all(), d.prepare("select id, side, quote_amount, token_amount from trades order by id").all()]); d.close(); return r; };
  assert.equal(read(".data/e2e-index.db"), read(".data/e2e-chain.db"));
  const pad = (x) => x.slice(2).toLowerCase().padStart(64, "0"); const t = await (await fetch(`${a.url}/api/tokens/${token}`)).json();
  for (const h of t.topHolders) assert.equal(BigInt(await rpc("eth_call", [{ to: token, data: `0x70a08231${pad(h.account)}` }, "latest"])), BigInt(h.balance));
})]));
const failed = results.filter((r) => r.status === "rejected");
if (failed.length) { const h = Number(await rpc("eth_blockNumber")); for (let n = h; n > h - 6; n--) for (const x of (await rpc("eth_getBlockByNumber", [`0x${n.toString(16)}`, true])).transactions) { const r = await rpc("eth_getTransactionReceipt", [x.hash]); if (r.status === "0x0") console.error(`  Reverted in block ${n}: used ${Number(r.gasUsed)} of ${Number(x.gas)} gas`); } }
await browser.close(); stopAll();
for (const f of failed) console.error(`  FAIL ${f.reason.message}\n${a.log().slice(-1500)}`);
console.log(failed.length ? "Chain mode: failed" : "Chain mode: passed"); process.exit(failed.length ? 1 : 0);
