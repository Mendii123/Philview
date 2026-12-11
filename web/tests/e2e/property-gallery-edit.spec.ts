import { test, expect } from '@playwright/test';
import { waitForAppReady } from './helpers/session';
import { openDemoAccountant } from './helpers/staff-session';

/** Real accountant form, local draft changes only. Never saves or deletes production photos. */
test('accountant can remove saved and pending gallery photos, then cancel without changing the property', async ({ page, baseURL }) => {
  let finishMaps = () => {};
  let closeSession = async () => {};
  const pending = new Promise<void>(resolve => { finishMaps = resolve; });
  if (baseURL && ['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
    await page.route('https://maps.googleapis.com/**', async route => { await pending; if (!page.isClosed()) await route.abort().catch(() => {}); });
  }
  try {
    closeSession = await openDemoAccountant(page);
    await page.goto('/accountant/properties'); await waitForAppReady(page);
    const edit = page.getByRole('button', { name: 'Edit property Villa Hasen', exact: true });
    await edit.click();
    const saved = page.getByRole('img', { name: /^Existing gallery photo / });
    await expect(saved.first()).toBeVisible();
    const count = await saved.count();
    await page.getByRole('button', { name: 'Remove gallery photo 1', exact: true }).click();
    expect(await saved.count()).toBeLessThan(count);
    await page.locator('#prop-edit-gallery').setInputFiles([
      { name: 'qa-one.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWioAAAAASUVORK5CYII=', 'base64') },
      { name: 'qa-two.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWioAAAAASUVORK5CYII=', 'base64') },
    ]);
    await expect(page.getByRole('img', { name: /^New gallery photo preview/ })).toHaveCount(2);
    await page.getByRole('button', { name: 'Remove new gallery photo 1', exact: true }).click();
    await expect(page.getByRole('img', { name: /^New gallery photo preview/ })).toHaveCount(1);
    await expect(page.locator('#prop-edit-gallery').locator('..')).toContainText('qa-two.png');
    const remaining = await saved.count();
    for (let index = 0; index < remaining; index += 1) {
      if (await saved.count() === 0) break;
      await page.getByRole('button', { name: 'Remove gallery photo 1', exact: true }).click();
    }
    await expect(saved).toHaveCount(0);
    await expect(page.getByText('No gallery photos yet.', { exact: true })).toBeVisible();
    if (await page.getByRole('img', { name: 'Current property cover', exact: true }).count()) {
      await page.getByRole('button', { name: 'Remove cover photo', exact: true }).click();
    }
    await expect(page.getByRole('img', { name: 'Current property cover', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await edit.click();
    await expect(saved).toHaveCount(count);
    await expect(page.getByRole('img', { name: /^New gallery photo preview/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  } finally { finishMaps(); await page.close(); await closeSession(); }
});

test('new-property photo selections can be removed without uploading or submitting', async ({ page, baseURL }) => {
  let closeSession = async () => {};
  let finishMaps = () => {};
  const pending = new Promise<void>(resolve => { finishMaps = resolve; });
  if (baseURL && ['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) {
    await page.route('https://maps.googleapis.com/**', async route => { await pending; if (!page.isClosed()) await route.abort().catch(() => {}); });
  }
  try {
    closeSession = await openDemoAccountant(page);
    await page.goto('/accountant/properties'); await waitForAppReady(page);
    await page.getByRole('button', { name: 'Add property', exact: true }).click();
    const file = { name: 'qa-selected.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWioAAAAASUVORK5CYII=', 'base64') };
    await page.locator('#prop-gallery').setInputFiles([file]);
    await expect(page.getByRole('img', { name: 'Gallery preview 1', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Remove selected gallery photo 1', exact: true }).click();
    await expect(page.getByRole('img', { name: /^Gallery preview / })).toHaveCount(0);
    await page.locator('#prop-image').setInputFiles(file);
    await page.getByRole('button', { name: 'Remove selected cover photo', exact: true }).click();
    await expect(page.getByRole('img', { name: 'Property preview', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close property form', exact: true }).click();
  } finally { finishMaps(); await page.close(); await closeSession(); }
});
