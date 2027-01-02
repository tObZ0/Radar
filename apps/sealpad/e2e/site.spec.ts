import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { Keypair } from '@solana/web3.js';
import { installWallet } from './wallet';

// A real launch, made through the site (full-launch.spec.ts) against the real pump.fun program on a
// local validator, with the accounts it created.
const fixture = (f: string) => readFileSync(new URL(`../test/fixtures/${f}`, import.meta.url), 'utf8');
const bundleText = fixture('pump.bundle.json');
const bundle = JSON.parse(bundleText);
const accounts: Record<string, unknown> = JSON.parse(fixture('pump.accounts.json'));

async function serveChain(page: Page, change: (a: Record<string, unknown>) => void = () => undefined) {
  const data = structuredClone(accounts);
  change(data);
  await page.route('**/api/rpc/*', async (route) => {
    const { method, params } = route.request().postDataJSON();
    if (method !== 'getMultipleAccounts') return route.fulfill({ json: { error: { message: 'not in fixture' } } });
    await route.fulfill({ json: { result: { value: params[0].map((k: string) => data[k] ?? null) } } });
  });
}
const statuses = (page: Page) =>
  page.locator('[data-check]').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')));

async function verifyPasted(page: Page, text: string, address?: string) {
  await page.goto('/verify');
  await page.getByLabel('A saved record').check();
  await page.getByLabel('Or paste the record').fill(text);
  if (address !== undefined) await page.getByLabel(/Contract address/).fill(address);
  await page.getByRole('button', { name: 'Check' }).click();
}

test('every page has its own route, title and shared navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  for (const [name, path] of [['Launch', '/launch'], ['Screener', '/screener'], ['Verify', '/verify'], ['Docs', '/docs'], ['Home', '/']] as const) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    await expect(page).toHaveURL(path);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('[aria-current=page]')).toHaveText(name);
  }
  expect(errors).toEqual([]);
});

test('a genuine record passes all five checks', async ({ page }) => {
  await serveChain(page);
  await verifyPasted(page, bundleText);
  await expect(page.getByRole('heading', { name: 'Valid seal', exact: true })).toBeVisible();
  expect(await statuses(page)).toEqual(['pass', 'pass', 'pass', 'pass', 'pass']);
});

test('a record can be uploaded as a file', async ({ page }) => {
  await serveChain(page);
  await page.goto('/verify');
  await page.getByLabel('A saved record').check();
  await page.getByLabel('Record file').setInputFiles({ name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(bundleText) });
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByRole('heading', { name: 'Valid seal', exact: true })).toBeVisible();
});

test('a changed record fails, and an edit clears the old result', async ({ page }) => {
  await serveChain(page);
  const record = Buffer.from(bundle.record, 'base64').toString().replace('"name":"W', '"name":"Z');
  await verifyPasted(page, JSON.stringify({ ...bundle, record: Buffer.from(record).toString('base64') }));
  await expect(page.getByRole('heading', { name: 'Seal failed' })).toBeVisible();
  expect(await statuses(page)).toEqual(['pass', 'failed', 'pass', 'pass', 'failed']);
  await page.getByLabel(/Contract address/).fill('');
  await expect(page.locator('[data-check]')).toHaveCount(0);
});

test('with no address, the address steps are not checked', async ({ page }) => {
  await serveChain(page);
  await verifyPasted(page, bundleText, '');
  await expect(page.getByRole('heading', { name: 'Not fully checked' })).toBeVisible();
  expect(await statuses(page)).toEqual(['pass', 'pass', 'pass', 'not-checked', 'not-checked']);
});

test('a Solana outage is not checked, not a pass', async ({ page }) => {
  await page.route('**/api/rpc/*', (r) => r.fulfill({ status: 502, json: { error: 'down' } }));
  await verifyPasted(page, bundleText);
  await expect(page.getByRole('heading', { name: 'Not fully checked' })).toBeVisible();
  expect(await statuses(page)).toEqual(['pass', 'pass', 'pass', 'pass', 'not-checked']);
});

test('bad input is explained', async ({ page }) => {
  await verifyPasted(page, 'hello');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('not JSON');
  await page.getByLabel('A contract address').check();
  await page.getByLabel(/Contract address/).fill('nope');
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('not a Solana address');
});

test('the coin page runs the checks and offers the record', async ({ page }) => {
  await serveChain(page);
  await page.route(`**/api/records/devnet/${bundle.mint}`, (r) => r.fulfill({ body: bundleText }));
  await page.goto(`/coin/${bundle.mint}`);
  await expect(page.getByTestId('seal')).toContainText('Valid seal');
  await expect(page.locator('[data-risk]')).toHaveCount(6);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download record' }).click()]);
  expect(readFileSync(await file.path(), 'utf8')).toBe(bundleText);
});

test('a coin with no record shows no seal and nothing passes', async ({ page }) => {
  await serveChain(page);
  await page.goto('/coin/So11111111111111111111111111111111111111112');
  await expect(page.getByTestId('seal')).toContainText('No seal');
  expect(new Set(await statuses(page))).toEqual(new Set(['not-checked']));
  expect((await page.goto('/coin/not-an-address'))!.status()).toBe(404);
});

test('sealing runs in the browser, and survives a reload', async ({ page }) => {
  const posted: string[] = [];
  page.on('request', (r) => r.method() !== 'GET' && posted.push(`${r.url()} ${r.postData()}`));
  await installWallet(page, Keypair.generate());
  await page.goto('/launch');
  await page.getByRole('button', { name: 'Connect Test Wallet' }).click();
  await page.getByRole('button', { name: 'Create a key' }).click();
  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download private key backup' }).click(),
  ]);
  const { seed } = JSON.parse(readFileSync(await backup.path(), 'utf8'));
  await page.getByRole('button', { name: 'Sign the launch terms' }).click();
  await expect(page.getByText('Name is required.')).toBeVisible();
  await page.getByLabel('Coin name').fill('Browser Coin');
  await page.getByLabel('Ticker').fill('BRWSR');
  await page.getByRole('button', { name: 'Sign the launch terms' }).click();

  const mint = await page.getByTestId('mint').innerText();
  expect(mint).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  await page.reload();
  await expect(page.getByTestId('mint')).toHaveText(mint);
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  expect(stored).not.toContain(seed);
  expect(posted.join()).not.toContain(seed);
});

test('pages fit a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const p of ['/', '/launch', '/screener', '/verify', '/docs', `/coin/${bundle.mint}`]) {
    await page.goto(p);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), p).toBe(true);
  }
});

test('each fake on the home page is caught by its own check', async ({ page }) => {
  await page.goto('/');
  const gauge = page.getByRole('navigation', { name: 'The five checks' });
  const shown = () => gauge.locator('a').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')));
  const [pass, failed, no] = ['pass', 'failed', 'not-checked'];
  const all = [pass, pass, pass, pass, pass];
  const fakes: [string, () => Promise<void>, string[]][] = [
    ['record', () => page.getByRole('button', { name: 'Slip in a space' }).click(), [failed, failed, no, no, no]],
    ['signature', () => page.getByLabel('Change the ticker').fill('FAKE'), [pass, failed, pass, pass, pass]],
    ['signer', () => page.getByRole('button', { name: 'Sign with a stranger' }).click(), [pass, pass, failed, pass, pass]],
    ['address', () => page.getByRole('button', { name: 'Stick it on a copycat' }).click(), [pass, pass, pass, failed, pass]],
    ['solana', () => page.getByRole('button', { name: 'Secretly mint' }).click(), [pass, pass, pass, pass, failed]],
  ];
  // The gauge comes into view below the surface.
  await page.getByRole('link', { name: 'Dive in' }).click();
  await expect.poll(shown).toEqual(all);
  for (const [id, fake, expected] of fakes) {
    await fake();
    await expect.poll(shown, id).toEqual(expected);
    await page.locator(`#${id}`).getByRole('button', { name: 'Put it back' }).click();
    await expect.poll(shown, id).toEqual(all);
  }
});
