import { test, expect, type Locator } from '@playwright/test';
import { PhilipDemoSession } from './helpers/philip-session';
import { waitForAppReady } from './helpers/session';

async function expectReachable(button: Locator) {
  await expect(button).toBeVisible();
  const bounds = (await button.boundingBox())!;
  expect(await button.evaluate((el, point) => el.contains(document.elementFromPoint(point.x, point.y)), {
    x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2,
  })).toBe(true);
  await button.click({ trial: true });
}

test('cookie choices stay reachable above closed and open Philip for guests and customers', async ({ page }, info) => {
  test.setTimeout(120_000);
  let demo: PhilipDemoSession | undefined;
  await page.addInitScript(() => localStorage.removeItem('philview-cookie-consent'));
  try {
    for (const customer of [false, true]) {
      if (customer) { demo = await PhilipDemoSession.create(); await demo.open(page); }
      for (const width of [360, 390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/properties'); await waitForAppReady(page);
        const launcher = page.getByRole('button', { name: 'Open Philip, the AI chat assistant' });
        await expect(launcher).toBeAttached();
        const consent = page.getByRole('dialog', { name: 'Cookie consent', exact: true });
        await expectReachable(consent.getByRole('button', { name: 'Accept', exact: true }));
        await expectReachable(consent.getByRole('button', { name: 'Reject', exact: true }));
        await page.screenshot({ path: info.outputPath(`cookie-${customer ? 'customer' : 'guest'}-${width}.png`) });
        await consent.getByRole('button', { name: 'Reject', exact: true }).click();
        await expect(consent).toHaveCount(0);
        await launcher.click();
        await expect(page.getByRole('button', { name: 'Close chat', exact: true })).toBeVisible();
        // The footer dispatches this existing event. Reopen while chat is open to check its layer.
        await page.evaluate(() => window.dispatchEvent(new Event('philview:open-cookie-settings')));
        await expectReachable(consent.getByRole('button', { name: 'Accept', exact: true }));
        await expect(consent.getByRole('button', { name: 'Reject', exact: true })).toHaveCount(0);
        // Trial clicks never accept optional analytics, and no conversation message is sent.
      }
    }
  } finally { await page.close(); await demo?.close(); }
});
