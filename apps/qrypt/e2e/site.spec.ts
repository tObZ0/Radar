import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const pages = ["/", "/lab/keys", "/lab/sign", "/lab/verify", "/lab/playground", "/lab/history", "/xlayer", "/xlayer/verify", "/xlayer/record", "/docs", "/docs/algorithms", "/docs/keys", "/docs/signing", "/docs/verifying", "/docs/x-layer", "/docs/contract", "/docs/formats", "/docs/errors", "/security"];

for (const path of pages) {
  test(`${path} is accessible, fits the screen and links to real pages`, async ({ page }) => {
    expect((await page.goto(path))!.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    if (path === "/") await expect(page.getByText("Valid signature")).toBeVisible();
    if (path === "/xlayer") await expect(page.getByText("Responding correctly", { exact: true })).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "best-practice"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    const hrefs = await page.locator("a[href^='/']").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
    for (const href of hrefs) expect(pages, `${path} links to ${href}`).toContain(href);
  });
}

test.describe("404", () => {
  test.use({ allowedConsole: [[/status of 404/], { option: true }] as never });
  test("unknown pages give a helpful 404", async ({ page }) => {
    expect((await page.goto("/nope"))!.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
  });
});
