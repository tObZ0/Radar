import { createLocalXLayer } from "../test/local-evm";
import { expect, installWallet, signInLab, test } from "./fixtures";

test("status page reports live probe results, including failure", async ({ page }) => {
  await page.goto("/xlayer");
  const card = (name: string) => page.locator("section", { has: page.getByRole("heading", { name, level: 3 }) }).last();
  await expect(card("X Layer Testnet").getByText("Responding correctly", { exact: true })).toHaveCount(2);
  await expect(card("X Layer Testnet").getByText("1952")).toBeVisible();
  await expect(card("X Layer Mainnet").getByText("Unreachable")).toBeVisible();
  await expect(card("X Layer Mainnet").getByText(/Unverified, so QRYPT does not use it/)).toBeVisible();
});

for (const algorithm of ["ML-DSA-65", "SLH-DSA-SHA2-128s"]) {
  test(`${algorithm}: read-only verification, then a changed message`, async ({ page }) => {
    await signInLab(page, algorithm);
    await page.getByRole("link", { name: "Check it on X Layer Testnet" }).click();
    const verify = page.getByRole("button", { name: "Verify on X Layer Testnet" });
    await verify.click();
    await expect(page.getByText("Accepted by X Layer Testnet")).toBeVisible();
    await expect(page.getByText(/there is no transaction hash/)).toBeVisible();
    await expect(page.getByText(`0x${"0".repeat(63)}1`)).toBeVisible();
    await page.getByLabel("Message", { exact: true }).fill("something else");
    await verify.click();
    await expect(page.getByText("Rejected by X Layer Testnet")).toBeVisible();
  });
}

test.describe("network problems are not reported as verdicts", () => {
  test.use({ evm: async ({}, provide) => provide(await createLocalXLayer({ precompiles: false })) });
  test("missing precompile", async ({ page }) => {
    await signInLab(page);
    await page.getByRole("link", { name: "Check it on X Layer Testnet" }).click();
    await page.getByRole("button", { name: "Verify on X Layer Testnet" }).click();
    await expect(page.getByText(/precompile is not active there/)).toBeVisible();
  });
});
test("unreachable RPC", async ({ page }) => {
  await signInLab(page);
  await page.getByRole("link", { name: "Check it on X Layer Testnet" }).click();
  await page.unrouteAll();
  await page.route(/xlayer\.tech|okx\.com/, (r) => r.abort());
  await page.getByRole("button", { name: "Verify on X Layer Testnet" }).click();
  await expect(page.getByText(/Could not reach the X Layer Testnet RPC/)).toBeVisible();
});

test("wallet: connect, switch network, deploy, record, reject, disconnect", async ({ page, evm }) => {
  const reject = { value: false };
  const account = await installWallet(page, evm, { chainId: "0x1", reject });
  await signInLab(page);
  await page.getByRole("link", { name: "X Layer", exact: true }).first().click();
  await page.getByRole("link", { name: "Record onchain" }).first().click();

  const record = page.getByRole("button", { name: "Verify and record on testnet" });
  await expect(record).toBeDisabled();
  await page.getByRole("button", { name: "Connect Test Wallet" }).click();
  await expect(page.getByText(account.address)).toBeVisible();
  await expect(page.getByText("Ethereum (chain ID 1)")).toBeVisible();
  await expect(page.getByText("Wrong network")).toBeVisible();
  await expect(record).toBeDisabled();
  await page.getByRole("button", { name: "Switch to X Layer Testnet" }).click();
  await expect(page.getByText("X Layer Testnet (chain ID 1952)")).toBeVisible();

  await page.getByRole("button", { name: "Deploy QryptVerifier to testnet" }).click();
  await expect(page.getByText("Contract deployed")).toBeVisible();

  await record.click();
  await expect(page.getByText("Verified and recorded onchain")).toBeVisible();
  const tx = await page.getByRole("link", { name: /^0x[0-9a-f]{64}/ }).last().getAttribute("href");
  expect(tx).toMatch(/^https:\/\/www\.okx\.com\/web3\/explorer\/xlayer-test\/tx\/0x[0-9a-f]{64}$/);
  const receipt = (await evm.rpc("eth_getTransactionReceipt", [tx!.split("/").pop()])) as { status: string; blockNumber: string };
  expect(receipt.status).toBe("0x1");
  await expect(page.locator("dd", { hasText: new RegExp(`^${Number(receipt.blockNumber)}$`) })).toBeVisible();
  await expect(page.getByText("SignatureVerified")).toBeVisible();

  // A bad signature is stopped in simulation: no transaction and no hash.
  await page.getByLabel("Message", { exact: true }).fill("Transfer 99 OKB to Mallory");
  const before = await evm.rpc("eth_blockNumber");
  await record.click();
  await expect(page.getByText(/The precompile rejected this signature/)).toBeVisible();
  expect(await evm.rpc("eth_blockNumber")).toBe(before);

  reject.value = true;
  await page.getByRole("button", { name: "Use my last signature" }).click();
  await record.click();
  await expect(page.getByText(/You declined the request/)).toBeVisible();

  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect Test Wallet" })).toBeVisible();
  await expect(record).toBeDisabled();

  // The deployed contract is remembered after a reload, once its code has been checked again.
  await page.reload();
  await expect(page.getByText("Deploy another copy")).toBeVisible();
});

test("a contract with different code is refused", async ({ page }) => {
  await page.goto("/xlayer/record");
  await expect(page.getByText("No wallet found in this browser")).toBeVisible();
  await page.getByText("Use a contract that is already deployed").click();
  await page.getByLabel("Contract address").fill("nonsense");
  await page.getByRole("button", { name: "Check and use" }).click();
  await expect(page.getByText(/not a valid contract address/)).toBeVisible();
  await page.getByLabel("Contract address").fill("0x00000000000000000000000000000000000000aa");
  await page.getByRole("button", { name: "Check and use" }).click();
  await expect(page.getByText(/not this version of QryptVerifier/)).toBeVisible();
});
