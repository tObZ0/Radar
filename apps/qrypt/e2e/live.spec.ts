import { expect, test } from "@playwright/test";

/** The unmodified production site against the real X Layer Testnet. */
test.skip(process.env.LIVE_RPC !== "1", "set LIVE_RPC=1 to use the real network");

test("live: the site verifies a fresh signature on X Layer Testnet", async ({ page }) => {
  await page.goto("/lab/keys");
  await page.getByRole("button", { name: "Generate key pair" }).click();
  await page.getByRole("link", { name: "Sign a message" }).click();
  await page.getByLabel("Message", { exact: true }).fill("live test");
  await page.getByRole("button", { name: "Sign message" }).click();
  await page.getByRole("link", { name: "Check it on X Layer Testnet" }).click();
  const verify = page.getByRole("button", { name: "Verify on X Layer Testnet" });
  await verify.click();
  await expect(page.getByText("Accepted by X Layer Testnet")).toBeVisible();
  await page.getByLabel("Message", { exact: true }).fill("live test, altered");
  await verify.click();
  await expect(page.getByText("Rejected by X Layer Testnet")).toBeVisible();
  await page.getByRole("link", { name: "Overview and status" }).click();
  await expect(page.getByText("Responding correctly", { exact: true }).first()).toBeVisible();
});
