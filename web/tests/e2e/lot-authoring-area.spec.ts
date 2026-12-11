import { test, expect } from '@playwright/test';
import { signInAs, waitForAppReady } from './helpers/session';

/** Read-only authoring check: opens the existing demo accountant's form without saving a listing. */
test('lot-only area is required in basic fields and calculates the price immediately', async ({ page, baseURL }) => {
  // This checks form arithmetic, not the SDK. The production Maps key rejects localhost.
  // Keep local requests pending to avoid its dev error overlay; live checks use the real SDK.
  let finishMaps = () => {};
  const pending = new Promise<void>(resolve => { finishMaps = resolve; });
  if (baseURL && ['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
    await page.route('https://maps.googleapis.com/**', async route => {
      await pending;
      if (!page.isClosed()) await route.abort().catch(() => {});
    });
  }
  try {
  await page.setViewportSize({ width: 390, height: 900 });
  await signInAs(page, 'accountant', /\/accountant$/);
  await page.goto('/accountant/properties'); await waitForAppReady(page);
  await page.getByRole('button', { name: 'Add property', exact: true }).click();
  await page.locator('#prop-type').click();
  await page.getByRole('option', { name: 'Lot Only', exact: true }).click();
  const area = page.locator('#prop-lot-area'), price = page.locator('#prop-price');
  await expect(area).toHaveCount(1); await expect(area).toHaveAttribute('required', '');
  await expect(price).toHaveAttribute('readonly', ''); await expect(price).toHaveValue('');
  await area.fill('96.5');
  await expect(price).toHaveValue(/3,281,000\.00/);
  const a = (await area.boundingBox())!, p = (await price.boundingBox())!;
  expect(Math.abs(p.y - a.y)).toBeLessThan(200);
  await area.fill('0'); await expect(price).toHaveValue('');
  expect(await area.evaluate(el => (el as HTMLInputElement).validity.rangeUnderflow)).toBe(true);
  await page.getByRole('button', { name: 'Close property form', exact: true }).click();
  } finally { finishMaps(); await page.close(); }
});
