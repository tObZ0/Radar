import { test, expect } from "./fixtures";

test("landing page renders with live protocol verification and security headers", async ({ page, errors }) => {
  const res = await page.goto("/");
  const headers = res!.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("http://127.0.0.1:8545");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("no-referrer");

  await expect(page.getByRole("heading", { name: /Be paid\.\s*Stay unseen\./ })).toBeVisible();
  await page.locator("#protocol").scrollIntoViewIfNeeded();
  await expect(page.locator("#protocol").getByText("bytecode verified")).toHaveCount(2);
  await page.getByRole("button", { name: "Is SHADE a mixer?" }).click();
  expect(errors).toEqual([]);
});

test("unknown routes show the branded 404", async ({ page }) => {
  await page.goto("/does-not-exist");
  await expect(page.getByText("Nothing here but shade.")).toBeVisible();
});

test("app pages render a locked state without a wallet", async ({ page, errors }) => {
  for (const path of ["/app", "/app/receive", "/app/collect", "/app/requests", "/app/invoices", "/app/history", "/app/identity"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect" }).first()).toBeVisible();
  }
  await page.goto("/app/security");
  await expect(page.getByText("No keys in memory")).toBeVisible();
  expect(errors).toEqual([]);
});
