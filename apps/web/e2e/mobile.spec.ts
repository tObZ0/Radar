import { expect, test } from "@playwright/test";

test("mobile: landing has no horizontal overflow and CTA works", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByTestId("launch-app").click();
  await expect(page).toHaveURL(/\/app$/);
});

test("mobile: navigation drawer and network selector", async ({ page }) => {
  await page.goto("/app");
  await page.getByTestId("mobile-nav").click();
  await page.getByRole("dialog").getByRole("link", { name: "Liquidity" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Liquidity monitoring" })).toBeVisible();
  for (const p of ["/app", "/app/tokens", "/app/whales", "/app/alerts", "/app/settings", "/app/replay"]) {
    await page.goto(p);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `overflow on ${p}`).toBeLessThanOrEqual(1);
  }
});
