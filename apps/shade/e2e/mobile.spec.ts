import { test, expect } from "./fixtures";

test("mobile: landing and app navigation drawer", async ({ page, errors }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Be paid/ })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  await page.goto("/app");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Invoices" }).click();
  await expect(page.getByRole("heading", { name: "Invoices", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
