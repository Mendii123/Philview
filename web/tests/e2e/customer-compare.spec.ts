import { test, expect } from '@playwright/test';
import { PhilipDemoSession } from './helpers/philip-session';
import { waitForAppReady } from './helpers/session';

test('signed-in customer can compare, filter, remove and clear property selections', async ({ page }, info) => {
  const session = await PhilipDemoSession.create();
  try {
    await session.open(page);
    await page.goto('/client/properties'); await waitForAppReady(page);
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({width, height:900});
      const checks = page.getByRole('checkbox', { name: /^Compare / });
      await expect(checks.nth(1)).toBeVisible({ timeout: 15_000 });
      const inputId = (await checks.nth(0).getAttribute('id'))!;
      const label = page.locator(`label[for="${inputId}"]`);
      const target = (await label.boundingBox())!;
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
      await expect(label).toHaveAttribute('for', inputId);
      const names = await checks.evaluateAll(nodes => nodes.slice(0, 2).map(node => node.getAttribute('aria-label')!.slice(8)));
      await checks.nth(0).check();
      const bar = page.getByRole('region', { name: 'Compare properties', exact: true });
      await expect(bar.getByRole('button', { name: 'Compare', exact: true })).toBeDisabled();
      await checks.nth(1).check();
      await expect(bar).toContainText('2 of 3 selected');
      const openCompare = bar.getByRole('button', { name: 'Compare', exact: true });
      const philip = page.locator('[data-philip-fab]');
      await expect(philip).toBeVisible();
      for (const control of [openCompare, philip]) {
        await expect.poll(() => control.evaluate(el => {
          const bounds = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
        })).toBe(true);
      }
      await openCompare.click();
      const dialog = page.getByRole('dialog', { name: 'Compare properties', exact: true });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await page.getByRole('searchbox', { name: 'Search properties' }).fill('no-matching-property-qa');
      await expect(checks).toHaveCount(0);
      await bar.getByRole('button', { name: 'Compare', exact: true }).click();
      await page.screenshot({path: info.outputPath(`compare-${width}.png`)});
      for (const name of names) await expect(dialog.getByRole('button', { name, exact: true })).toBeVisible();
      await expect(dialog.getByRole('rowheader', { name: 'Lot area', exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: `Remove ${names[0]} from the comparison`, exact: true }).click();
      await expect(dialog).not.toBeVisible();
      await expect(bar).toContainText('1 of 3 selected');
      await bar.getByRole('button', { name: 'Clear', exact: true }).click();
      await expect(bar).not.toBeVisible();
      await page.getByRole('searchbox', { name: 'Search properties' }).clear();
      await expect(checks.nth(1)).toBeVisible();
      await expect(checks.nth(0)).not.toBeChecked();
    }
  } finally { await page.close(); await session.close(); }
});
