import { expect, test } from "@playwright/test";

for (const path of ["/", "/features", "/dashboard"]) {
  test(`${path} fits a phone viewport`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}
