import { readFile } from "node:fs/promises";
import { expect, signInLab, test } from "./fixtures";

for (const [algorithm, pk, sk, sig] of [["ML-DSA-65", 1952, 4032, 3309], ["SLH-DSA-SHA2-128s", 32, 64, 7856]] as const) {
  test(`${algorithm}: generate, export, sign, verify, tamper, import`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    page.on("request", (r) => sent.push(r.url() + (r.postData() ?? "")));
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

    await page.goto("/lab/keys");
    await page.getByRole("radio", { name: new RegExp(`^${algorithm}`) }).check();
    await page.getByRole("button", { name: "Generate key pair" }).click();
    await page.getByRole("button", { name: "Copy public key" }).click();
    await expect(page.getByText("Copied")).toBeVisible();
    const publicKey = await clipboard();
    expect(publicKey).toMatch(new RegExp(`^0x[0-9a-f]{${pk * 2}}$`));

    // The private key is absent from the page until it is deliberately revealed.
    await expect(page.getByLabel("Private key", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Reveal" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel("Private key", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Reveal" }).click();
    await page.getByRole("button", { name: "Show private key" }).click();
    const secret = await page.getByLabel("Private key", { exact: true }).innerText();
    expect(secret).toMatch(new RegExp(`^0x[0-9a-f]{${sk * 2}}$`));
    // Both private keys contain public fields, so look for a part that is truly secret:
    // K in ML-DSA (bytes 32 to 63) and sk_seed in SLH-DSA (bytes 0 to 15).
    const marker = algorithm === "ML-DSA-65" ? secret.slice(66, 130) : secret.slice(2, 34);
    await page.getByRole("button", { name: "Copy private key" }).click();
    await expect.poll(clipboard).toBe(secret);
    await page.getByRole("button", { name: "Hide" }).click();
    await expect(page.getByLabel("Private key", { exact: true })).toHaveCount(0);

    const publicDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    expect(await readFile(await (await publicDownload).path(), "utf8")).not.toContain("secretKey");
    await page.getByRole("button", { name: "Download private key" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download unencrypted file" }).click();
    const keyFile = await readFile(await (await download).path(), "utf8");
    expect(JSON.parse(keyFile)).toMatchObject({ format: "qrypt-private-key", algorithm, publicKey, secretKey: secret });

    // Import that file into a fresh tab state, then sign.
    await page.goto("/lab/sign");
    await page.getByRole("radio", { name: new RegExp(`^${algorithm}`) }).check();
    await expect(page.getByRole("button", { name: "Sign message" })).toBeDisabled();
    await page.getByLabel("Open key file").setInputFiles({ name: "key.json", mimeType: "application/json", buffer: Buffer.from(keyFile) });
    await page.getByRole("button", { name: "Check and use this key" }).click();
    await expect(page.getByText("Using the key in this tab")).toBeVisible();
    await page.getByRole("button", { name: "Sign message" }).click();
    await expect(page.getByText("Enter a message first.")).toBeVisible();
    await page.getByLabel("Message", { exact: true }).fill("Transfer 10 OKB to Alice");
    await page.getByRole("button", { name: "Sign message" }).click();
    await expect(page.getByText(/^Signed in /)).toBeVisible();
    await page.getByRole("button", { name: "Copy signature" }).click();
    await expect.poll(clipboard).toMatch(new RegExp(`^0x[0-9a-f]{${sig * 2}}$`));
    const sigDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const sigFile = await readFile(await (await sigDownload).path(), "utf8");
    expect(sigFile).not.toContain(marker);

    // Verify from the files alone, as a recipient would.
    await page.goto("/lab/verify");
    await page.getByLabel("Open signature file").setInputFiles({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(sigFile) });
    await page.getByLabel("Message", { exact: true }).fill("Transfer 10 OKB to Alice");
    const verify = page.getByRole("button", { name: "Verify signature" });
    await verify.click();
    await expect(page.getByText("Valid signature", { exact: true })).toBeVisible();
    await page.getByLabel("Message", { exact: true }).fill("Transfer 10 OKB to Alicf");
    await expect(page.getByText("Valid signature", { exact: true })).toHaveCount(0); // a stale verdict never lingers
    await verify.click();
    await expect(page.getByText("Invalid signature", { exact: true })).toBeVisible();
    await page.getByLabel("Signature", { exact: true }).fill("0x1234");
    await verify.click();
    await expect(page.getByText("Verification error", { exact: true })).toBeVisible();

    // No private key material went over the network or into browser storage.
    expect(sent.filter((s) => s.includes(marker))).toEqual([]);
    expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]))).not.toContain(marker);
  });
}

test("private key import explains what is wrong", async ({ page }) => {
  await page.goto("/lab/sign");
  const box = page.getByLabel("Import a private key");
  const use = page.getByRole("button", { name: "Check and use this key" });
  for (const [text, message] of [
    ["0x12", /expected 4,032 bytes, got 1/],
    ["not a key!", /neither valid hex nor valid Base64/],
    [`0x${"00".repeat(4032)}`, /damaged/],
    ['{"format":"qrypt-public-key"}', /algorithm is not supported|version/],
  ] as const) {
    await box.fill(text);
    await use.click();
    await expect(page.getByText(message)).toBeVisible();
  }
});

test("a private key file pasted into the verifier is refused and not shown", async ({ page }) => {
  await page.goto("/lab/verify");
  const file = JSON.stringify({ format: "qrypt-private-key", version: 1, algorithm: "SLH-DSA-SHA2-128s", publicKey: `0x${"11".repeat(32)}`, secretKey: `0x${"22".repeat(64)}` });
  await page.getByLabel("Open public key file").setInputFiles({ name: "k.json", mimeType: "application/json", buffer: Buffer.from(file) });
  await expect(page.getByText(/This is a private key file/)).toBeVisible();
  await expect(page.getByLabel("Public key", { exact: true })).toHaveValue("");
});

test("playground detects a flipped bit and a changed message", async ({ page }) => {
  await page.goto("/lab/playground");
  await page.getByRole("button", { name: "Generate, sign and verify" }).click();
  const again = page.getByRole("button", { name: "Check again" });
  await again.click();
  await expect(page.getByText("Valid signature", { exact: true })).toBeVisible();
  await page.getByRole("img", { name: /The signature drawn/ }).click({ position: { x: 50, y: 20 } });
  await expect(page.getByText(/Bit flipped in byte/)).toBeVisible();
  await again.click();
  await expect(page.getByText("Invalid signature", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo changes" }).click();
  await page.getByLabel("Message", { exact: true }).fill("Meet me at the bridge at ten.");
  await again.click();
  await expect(page.getByText("Invalid signature", { exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "Base64" }).check();
  await expect(page.getByText(/written in 4,412 characters/)).toBeVisible();
});

test("history records operations without secrets, and can be cleared", async ({ page }) => {
  await signInLab(page, "ML-DSA-65", "a very private message");
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("main").locator("ol > li").filter({ hasText: "Generate keys" })).toHaveCount(1);
  await expect(page.getByRole("main").locator("ol > li").filter({ hasText: "Sign message" })).toHaveCount(1);
  await expect(page.getByText("a very private message")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear history" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Clear" }).click();
  await expect(page.getByText(/Nothing yet/)).toBeVisible();
});

test("replacing and erasing keys needs confirmation", async ({ page }) => {
  await page.goto("/lab/keys");
  await page.getByRole("button", { name: "Generate key pair" }).click();
  const shown = page.getByLabel("Public key", { exact: true });
  const first = await shown.innerText();
  await page.getByRole("button", { name: "Generate a new pair" }).click();
  await page.keyboard.press("Escape");
  await expect(shown).toHaveText(first);
  await page.getByRole("button", { name: "Generate a new pair" }).click();
  await page.getByRole("button", { name: "Replace" }).click();
  await expect(shown).not.toHaveText(first);
  await page.getByRole("button", { name: "Erase all keys" }).click();
  await page.getByRole("button", { name: "Erase", exact: true }).click();
  await expect(page.getByText(/No ML-DSA-65 keys yet/)).toBeVisible();
});

test("homepage proof reacts to every keystroke", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Valid signature")).toBeVisible();
  const box = page.getByLabel("Message to verify");
  await box.press("End");
  await box.pressSequentially("!");
  await expect(page.getByText(/^Invalid:/)).toBeVisible();
  await box.press("Backspace");
  await expect(page.getByText("Valid signature")).toBeVisible();
});

test("the browser blocks exfiltration from the page and from the crypto worker", async ({ page, request }) => {
  const workers: string[] = [];
  page.on("worker", (w) => workers.push(w.url()));
  const response = await page.goto("/lab/keys");
  const csp = response!.headers()["content-security-policy"]!;
  expect(csp).toContain("'strict-dynamic'");
  expect(csp.match(/script-src[^;]*/)![0]).not.toMatch(/unsafe/);
  await page.getByRole("button", { name: "Generate key pair" }).click();
  await expect(page.getByLabel("Public key", { exact: true })).toBeVisible();
  expect(workers).toHaveLength(1);
  expect((await request.get(workers[0]!)).headers()["content-security-policy"]).toBe("default-src 'none'; script-src 'self'; connect-src 'none'");
  const escaped = await page.workers()[0]!.evaluate(() => fetch("/icon.svg").then(() => true, () => false));
  expect(escaped).toBe(false);
});
test.describe("page CSP", () => {
  test.use({ allowedConsole: [[/Content Security Policy|Refused to connect|violates/], { option: true }] as never });
  test("page cannot reach an unlisted host", async ({ page }) => {
    await page.goto("/lab/keys");
    expect(await page.evaluate(() => fetch("https://example.com/").then(() => true, () => false))).toBe(false);
  });
});
