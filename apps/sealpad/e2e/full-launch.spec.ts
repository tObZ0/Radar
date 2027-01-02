/**
 * The whole launch through the website. Needs a funded test wallet, so it runs
 * only when one is given:
 *
 *   SEALPAD_PAYER=key.json VENUE=pump.fun npx playwright test full-launch
 *
 * EXISTING=<contract address> seals a coin that this wallet launched elsewhere instead.
 * Both need the site running on port 3100 against devnet or a local validator.
 */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { Keypair } from '@solana/web3.js';
import { installWallet } from './wallet';

const { SEALPAD_PAYER, EXISTING, VENUE = 'meteora' } = process.env;

test('launch a coin through the website', async ({ page }) => {
  test.skip(!SEALPAD_PAYER, 'needs SEALPAD_PAYER');
  test.setTimeout(240_000);
  await installWallet(page, Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(SEALPAD_PAYER!, 'utf8')))));
  await page.goto('/launch');
  await page.getByRole('button', { name: 'Connect Test Wallet' }).click();
  if (EXISTING) {
    await page.getByText('Already launched it on Hewn').click();
    await page.getByLabel('Contract address of your coin').fill(EXISTING);
    await page.getByRole('button', { name: 'Use this coin' }).click();
    await expect(page.getByText(/^Sealing /)).toBeVisible();
  } else {
    await page.getByLabel('Coin name').fill('Website Launch');
    await page.getByLabel('Ticker').fill('SITE');
    await page.getByLabel('Trade venue').selectOption(VENUE);
  }
  await page.getByRole('button', { name: 'Create a key' }).click();
  await page.getByRole('button', { name: 'Sign the launch terms' }).click();
  const mint = await page.getByTestId('mint').innerText();

  await page.getByRole('button', { name: EXISTING ? 'Publish the record' : 'Launch the coin' }).click();
  await expect(page, 'see the alert on the page if this fails').toHaveURL(new RegExp(`/coin/${mint}`), { timeout: 120_000 });
  await expect(page.locator('[data-status=pass]')).toHaveCount(5, { timeout: 30_000 });
  await expect(page.getByTestId('seal')).toContainText('Valid seal');
  await page.locator('[data-risk]').first().waitFor();
  console.log(await page.getByRole('main').innerText());
  await page.screenshot({ path: `test-results/full-launch-${VENUE}.png`, fullPage: true });
});
