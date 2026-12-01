import { test, expect, installTestWallet, unlockIdentity, connectWallet } from "./fixtures";
import { KEYS } from "./env";

test("invoice: create, verify on the payer side, pay, and track to paid", async ({ browser }) => {
  const mctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const m = await mctx.newPage();
  await installTestWallet(m, KEYS.carol);
  await m.goto("/app/invoices");
  await unlockIdentity(m);
  await m.getByRole("button", { name: "New invoice" }).first().click();
  await m.getByPlaceholder("Your business").fill("Studio Noir");
  await m.getByPlaceholder("Customer (optional)").fill("Acme Corp");
  await m.getByLabel("Item description").first().fill("Identity system");
  await m.getByLabel("Unit price").first().fill("0.75");
  await m.getByRole("button", { name: "Add line" }).click();
  await m.getByLabel("Item description").nth(1).fill("Revisions");
  await m.getByLabel("Quantity").nth(1).fill("2");
  await m.getByLabel("Unit price").nth(1).fill("0.125");
  await m.getByRole("button", { name: "Create signed invoice" }).click();
  await expect(m.getByText(/Invoice INV-0001 ready/)).toBeVisible();
  const link = (await m.getByRole("dialog").locator("code").innerText()).trim();
  await m.getByRole("button", { name: "Done" }).click();
  await expect(m.getByText("open", { exact: true })).toBeVisible();

  // Tampered request: change the memo-free invoice's customer and keep the old signature.
  const encoded = link.split("#req=")[1]!;
  const body = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  body.invoice.customer = "Mallory";
  const tampered = `${link.split("#req=")[0]}#req=${Buffer.from(JSON.stringify(body)).toString("base64url")}`;

  const pctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await pctx.newPage();
  await installTestWallet(p, KEYS.payer);
  await p.goto(tampered);
  await expect(p.getByText("signature invalid")).toBeVisible();
  await expect(p.getByText("Do not pay this request")).toBeVisible();

  await p.goto("about:blank");
  await p.goto(link);
  await expect(p.getByText(/signed by/)).toBeVisible();
  await expect(p.getByText("Studio Noir").first()).toBeVisible();
  await expect(p.getByText("Total due")).toBeVisible();
  await connectWallet(p);
  await p.getByRole("button", { name: /Review payment/ }).click();
  await p.getByRole("button", { name: /Send privately/ }).click();
  await expect(p.getByText("Sent in private.")).toBeVisible({ timeout: 60_000 });

  await m.locator("aside a[href='/app/requests']").click();
  await m.locator("aside a[href='/app/invoices']").click();
  await expect(m.getByText("paid", { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(m.getByText("Paid 1 HYPE")).toBeVisible();
  await mctx.close();
  await pctx.close();
});

test("payment request with expiry and memo", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const m = await ctx.newPage();
  await installTestWallet(m, KEYS.alice);
  await m.goto("/app/requests");
  await unlockIdentity(m);
  await m.getByRole("button", { name: "New request" }).first().click();
  await m.getByPlaceholder("0.00").fill("0.42");
  await m.getByPlaceholder("What is this payment for?").fill("Coffee beans ☕");
  await m.getByRole("button", { name: "Create signed request" }).click();
  await expect(m.getByText("Request ready")).toBeVisible();
  const link = (await m.getByRole("dialog").locator("code").innerText()).trim();
  const p = await (await browser.newContext()).newPage();
  await p.goto(link);
  await expect(p.getByText("“Coffee beans ☕”")).toBeVisible();
  await expect(p.getByRole("heading", { name: /Pay 0\.42 HYPE/ })).toBeVisible();
  await expect(p.getByText(/Expires/)).toBeVisible();
});
