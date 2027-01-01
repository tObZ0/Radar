import { expect, test } from "./fixtures";

test("mobile menu works and a signature can be made by touch", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).tap();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Security Lab" }).tap();
  await expect(page).toHaveURL(/lab\/keys/);
  await expect(page.locator("#mobile-nav")).toHaveCount(0);
  await page.getByRole("button", { name: "Generate key pair" }).tap();
  await page.getByRole("link", { name: "Sign a message" }).tap();
  await page.getByLabel("Message", { exact: true }).fill("from a phone");
  await page.getByRole("button", { name: "Sign message" }).tap();
  await page.getByRole("link", { name: "Verify it" }).tap();
  await page.getByRole("button", { name: "Verify signature" }).tap();
  await expect(page.getByText("Valid signature", { exact: true })).toBeVisible();
});
