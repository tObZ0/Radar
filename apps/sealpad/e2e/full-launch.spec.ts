/**
 * The whole launch through the website, with a real 6-character search. Takes
 * minutes and needs a funded test wallet, so it runs only when one is given:
 *
 *   SEALPAD_PAYER=key.json VENUE=pump.fun npx playwright test full-launch
 *
 * Add SEARCH=helper to search with the faster command-line helper instead of the browser.
 * Run it with the site on port 3100 against devnet or a local validator.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { Keypair } from '@solana/web3.js';
import { installWallet } from './wallet';

const { SEALPAD_PAYER, VENUE = 'pump.fun', SEARCH } = process.env;

test('launch a coin through the website', async ({ page }) => {
  test.skip(!SEALPAD_PAYER, 'needs SEALPAD_PAYER');
  test.setTimeout(0);
  await installWallet(page, Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(SEALPAD_PAYER!, 'utf8')))));
  await page.goto('/launch');
  await page.getByRole('button', { name: 'Connect Test Wallet' }).click();
  await page.getByLabel('Coin name').fill('Website Launch');
  await page.getByLabel('Ticker').fill('SITE');
  await page.getByLabel('Trade venue').selectOption(VENUE);
  await page.getByRole('button', { name: 'Create a key' }).click();
  await page.getByRole('button', { name: 'Sign the launch terms' }).click();
  const fingerprint = await page.getByTestId('fingerprint').innerText();
  const began = Date.now();
  if (SEARCH === 'helper') {
    await page.getByText('Search faster on another computer').click();
    const [point, suffix] = (await page.getByTestId('helper-command').innerText()).split(' ').slice(-2) as [string, string];
    const { stdout } = await promisify(execFile)('cargo', ['run', '--release', '--quiet', '--', point, suffix], {
      cwd: new URL('../../../packages/sealpad-grind', import.meta.url),
    });
    await page.getByLabel('Result code').fill(stdout.trim());
    await page.getByRole('button', { name: 'Use this result' }).click();
  } else await page.getByRole('button', { name: 'Search for an address' }).click();
  await page.getByTestId('mint').waitFor({ timeout: 0 });
  const mint = await page.getByTestId('mint').innerText();
  console.log(fingerprint, mint, `${Math.round((Date.now() - began) / 1000)}s`);
  expect(mint.endsWith(fingerprint)).toBe(true);

  await page.getByRole('button', { name: 'Launch the coin' }).click();
  await expect(page, 'see the alert on the page if this fails').toHaveURL(new RegExp(`/coin/${mint}`), { timeout: 120_000 });
  await expect(page.locator('[data-status=pass]')).toHaveCount(5, { timeout: 30_000 });
  await expect(page.getByTestId('seal')).toContainText('Valid seal');
  await page.locator('[data-risk]').first().waitFor();
  console.log(await page.getByRole('main').innerText());
  await page.screenshot({ path: 'test-results/full-launch.png', fullPage: true });
});
