import { test, expect, installTestWallet, unlockIdentity } from "./fixtures";
import { KEYS } from "./env";

test("unlock derives a stable identity, locks on demand and on reload", async ({ page, errors }) => {
  await installTestWallet(page, KEYS.alice);
  await page.goto("/app/identity");
  await unlockIdentity(page);
  await expect(page.getByText("Identity fingerprint")).toBeVisible();
  const fingerprint = (await page.locator(".text-metal").first().innerText()).trim();
  expect(fingerprint).toMatch(/^[0-9A-F]{4}·[0-9A-F]{4}·[0-9A-F]{4}$/);
  const uri = (await page.locator("code", { hasText: "st:elysium:" }).first().innerText()).trim();
  expect(uri).toMatch(/^st:elysium:0x0[23][0-9a-f]{64}0[23][0-9a-f]{64}$/);

  // Lock from the header chip: keys are dropped.
  await page.locator("header").getByRole("button", { name: fingerprint }).click();
  await expect(page.getByRole("button", { name: /Sign to unlock/ })).toBeVisible();

  // Second unlock on this device needs only one signature and yields the same identity.
  await page.getByRole("button", { name: /Sign to unlock/ }).click();
  await expect(page.locator(".text-metal").first()).toHaveText(fingerprint);

  // A full reload never restores keys, but the public pay link remains available.
  await page.goto("/app/receive");
  await expect(page.getByText("Your pay link")).toBeVisible();
  await expect(page.locator("code").first()).toContainText(`/pay#to=${uri}`);
  await page.goto("/app/collect");
  await expect(page.getByRole("button", { name: /Sign to unlock/ })).toBeVisible();

  // Watch-only export round trip.
  await page.getByRole("button", { name: /Sign to unlock/ }).click();
  await page.locator("aside a[href='/app/security']").click();
  await page.getByRole("button", { name: "Reveal viewing key" }).click();
  await page.getByRole("button", { name: "Reveal", exact: true }).click();
  const viewingKey = (await page.locator("code", { hasText: "shadeview1:" }).innerText()).trim();
  await page.getByRole("button", { name: "Lock now" }).click();
  await page.getByPlaceholder("shadeview1:…").fill(viewingKey);
  await page.getByRole("button", { name: "Unlock watch-only" }).click();
  await expect(page.getByText("Unlocked — watch-only")).toBeVisible();
  await expect(page.locator("header").getByText(fingerprint)).toBeVisible();
  expect(errors).toEqual([]);
});
