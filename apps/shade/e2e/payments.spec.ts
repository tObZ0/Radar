import { test, expect, installTestWallet, unlockIdentity, connectWallet, rpcBalance } from "./fixtures";
import { KEYS, TEST_TOKEN } from "./env";

test("pay a link in HYPE and ERC-20, then discover and collect to a fresh wallet", async ({ browser }) => {
  // Recipient unlocks and shares their link.
  const merchantCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const merchant = await merchantCtx.newPage();
  await installTestWallet(merchant, KEYS.bob);
  await merchant.goto("/app/identity");
  await unlockIdentity(merchant);
  const uri = (await merchant.locator("code", { hasText: "st:elysium:" }).first().innerText()).trim();

  // Payer pays the link twice.
  const payerCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const payer = await payerCtx.newPage();
  const payerErrors: string[] = [];
  payer.on("pageerror", (e) => payerErrors.push(String(e)));
  await installTestWallet(payer, KEYS.payer);
  await payer.goto(`/pay#to=${uri}`);
  await connectWallet(payer);
  await payer.getByPlaceholder("0.00").fill("2.5");
  await payer.getByRole("button", { name: /Review payment/ }).click();
  await expect(payer.getByText("Max network fee")).toBeVisible();
  await payer.getByRole("button", { name: /Send privately/ }).click();
  await expect(payer.getByText("Sent in private.")).toBeVisible({ timeout: 60_000 });

  await payer.getByRole("button", { name: "Send another" }).click();
  await payer.getByRole("tab", { name: "ERC-20 token" }).click();
  await payer.getByPlaceholder("0x…").fill(TEST_TOKEN);
  await expect(payer.getByText("Test Dollar · TUSD · 6 decimals")).toBeVisible();
  await payer.getByPlaceholder("0.00").fill("40");
  await payer.getByRole("button", { name: /Review payment/ }).click();
  await expect(payer.getByText("Attach gas allowance")).toBeVisible();
  await payer.getByRole("button", { name: /Send privately/ }).click();
  await expect(payer.getByText("Sent in private.")).toBeVisible({ timeout: 60_000 });
  expect(payerErrors).toEqual([]);

  // Recipient finds both payments and collects them.
  await merchant.locator("aside a[href='/app/collect']").click();
  await expect(merchant.getByText(/one-time address(es)? holding funds/)).toBeVisible();
  await expect(merchant.getByText(/^40\s*TUSD$/).first()).toBeVisible();
  await merchant.getByRole("button", { name: "Select all" }).click();
  await merchant.getByRole("button", { name: /^Collect \(\d+\)/ }).click();
  const fresh = "0x000000000000000000000000000000000000c0de";
  await merchant.getByPlaceholder("0x…").fill(fresh);
  await expect(merchant.getByText(/\d+ payments to one destination/)).toBeVisible();
  await expect(merchant.getByText("Very recent payment")).toBeVisible();
  await expect(merchant.getByRole("button", { name: /Collect \d+ addresses/ })).toBeDisabled();
  await merchant.getByText("I understand the privacy trade-off.").click();
  await merchant.getByRole("button", { name: /Collect \d+ addresses/ }).click();
  await expect(merchant.getByRole("button", { name: "Done" })).toBeVisible({ timeout: 60_000 });
  await merchant.getByRole("button", { name: "Done" }).click();
  expect(await rpcBalance(fresh)).toBeGreaterThan(2_499_000_000_000_000_000n);

  await expect(merchant.getByText("All collected")).toBeVisible();
  await merchant.locator("aside a[href='/app/history']").click();
  await expect(merchant.getByText("Collected").first()).toBeVisible();
  await expect(merchant.getByText("Received", { exact: true }).nth(1)).toBeVisible();

  await merchantCtx.close();
  await payerCtx.close();
});

test("refuses to pay a plain address that never published stealth keys", async ({ page }) => {
  await installTestWallet(page, KEYS.carol);
  await page.goto("/app/send");
  await connectWallet(page);
  await page.getByPlaceholder(/pay#to=st:elysium/).fill("0x000000000000000000000000000000000000dEaD");
  await expect(page.getByText("This address has not published a stealth identity", { exact: false })).toBeVisible();
});

test("a wallet that published to the ERC-6538 registry can be paid by plain address", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const owner = await ctx.newPage();
  const account = await installTestWallet(owner, KEYS.dave);
  await owner.goto("/app/identity");
  await unlockIdentity(owner);
  const published = owner.getByText("Published — points to this identity");
  await expect(owner.getByRole("button", { name: "Publish" }).or(published)).toBeVisible();
  if (!(await published.isVisible())) await owner.getByRole("button", { name: "Publish" }).click();
  await expect(published).toBeVisible({ timeout: 30_000 });
  const fingerprint = (await owner.locator(".text-metal").first().innerText()).trim();

  const payer = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await installTestWallet(payer, KEYS.payer);
  await payer.goto("/app/send");
  await connectWallet(payer);
  await payer.getByPlaceholder(/pay#to=st:elysium/).fill(account.address);
  await expect(payer.getByText(`Resolved through the ERC-6538 registry entry`)).toBeVisible();
  await expect(payer.getByText(fingerprint).first()).toBeVisible();
});
