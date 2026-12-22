import { expect, test } from "@playwright/test";
import { decodeEtching } from "@radar/runes";

const script = async (page: import("@playwright/test").Page) => (await page.getByTestId("runestone").getAttribute("data-script"))!;

test("rune forge: typing a design produces a matching runestone and a shareable link", async ({ page }) => {
  await page.goto("/app/runes");
  const name = page.getByLabel(/^Name/);
  await name.fill("");
  await expect(page.getByRole("alert").filter({ hasText: "name" })).toBeVisible();
  await name.pressSequentially("dog go moon");
  await expect(name).toHaveValue("DOG•GO•MOON");
  await page.getByLabel("Decimals").fill("2");
  await page.getByLabel("Amount per mint").fill("1.5");
  expect(decodeEtching(await script(page))).toMatchObject({ name: "DOGGOMOON", divisibility: 2, terms: { amount: 150n, cap: 21000n } });

  // Editing mid-name keeps the caret in place.
  await name.press("Home");
  await name.pressSequentially("big ");
  await expect(name).toHaveValue("BIG•DOG•GO•MOON");

  const before = await script(page);
  await page.goto(page.url());
  await expect(name).toHaveValue("BIG•DOG•GO•MOON");
  expect(await script(page)).toBe(before);
});

test("rune forge: short names are locked and bad input explains itself", async ({ page }) => {
  await page.route("**/api/bitcoin/tip", (r) => r.fulfill({ json: { ok: true, data: { height: 900_000 } } }));
  await page.goto("/app/runes");
  await page.getByLabel(/^Name/).fill("BTC");
  await expect(page.getByTestId("unlock-status")).toContainText("Locked until block");
  await page.getByLabel(/^Name/).fill("A LONG RUNE NAME");
  await expect(page.getByTestId("unlock-status")).toContainText("unlocked");
  await page.getByLabel("Number of mints").fill("lots");
  await expect(page.getByText("Enter a positive number")).toBeVisible();
  await expect(page.getByTestId("race-start")).toBeDisabled();
});

test("rune forge: a mint race runs to a result and the card downloads", async ({ page }) => {
  await page.goto("/app/runes");
  await page.getByLabel("Number of mints").fill("60");
  await page.getByTestId("race-start").click();
  await page.getByTestId("race-fee").fill("90");
  await expect(page.getByTestId("race-result")).toBeVisible();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save image" }).click();
  expect((await dl).suggestedFilename()).toBe("MAGICINTERNETRUNE.png");
});
