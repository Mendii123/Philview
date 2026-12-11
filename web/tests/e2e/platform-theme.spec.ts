import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { PhilipDemoSession } from './helpers/philip-session';
import { waitForAppReady } from './helpers/session';

for (const dark of [false, true]) for (const width of [390, 1280]) {
  test(`manual-compatible headings and notifications: ${dark ? 'dark' : 'light'}, ${width}px`, async ({ page }, info) => {
    const demo = await PhilipDemoSession.create();
    try {
      await demo.open(page);
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => localStorage.setItem('philview-dark-mode', String(value)), dark);
      for (const route of ['/client', '/properties', '/client/appointments', '/client/balance', '/client/inquiries', '/client/documents', '/client/interiors']) {
        await page.goto(route); await waitForAppReady(page);
        await expect(page.locator('h1:visible')).toHaveCount(1);
        await expect(page.locator('.page-heading, .page-heading-icon')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({ path: info.outputPath(`${route.replaceAll('/', '_')}.png`), fullPage: true });
      }
      await page.getByRole('button', { name: /^Notifications(?:,|$)/ }).click();
      const popover = page.locator('[data-slot="popover-content"]');
      await expect(popover.getByText('Notifications', { exact: true })).toBeVisible();
      await expect(popover.getByText('Your updates', { exact: true })).toHaveCount(0);
      const bounds = (await popover.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
      await page.screenshot({ path: info.outputPath('notifications.png') });
      await page.mouse.move(0, 0); await page.waitForTimeout(400);
      await page.addScriptTag({ path: join(process.cwd(), 'node_modules/axe-core/axe.min.js') });
      const failures = await page.evaluate(async () => {
        const result = await (window as unknown as { axe: { run: (context: object, options: object) => Promise<{ violations: Array<{ id: string; impact: string; nodes: unknown[] }> }> } }).axe.run(
          { include: [['body']], exclude: [['.gm-style']] },
          { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } },
        );
        return result.violations.filter(v => ['serious', 'critical'].includes(v.impact));
      });
      if (failures.length) await info.attach('accessibility-details', { body: JSON.stringify(failures, null, 2), contentType: 'application/json' });
      expect(failures).toEqual([]);
    } finally { await page.close(); await demo.close(); }
  });
}
