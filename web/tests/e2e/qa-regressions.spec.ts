import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { signInAs, waitForAppReady } from './helpers/session';

test.setTimeout(60_000);

for (const width of [360, 390]) {
  test(`SQ-03: property row stays tappable around Philip at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/properties');
    await waitForAppReady(page);
    await expect(page.getByRole('button', { name: 'Open Philip, the AI chat assistant' })).toBeVisible();
    // A real selectable row at the bottom still exercises the original floating-overlay defect.
    // Lot 8 Block 9 was deleted from the live catalog; do not recreate business data for a test.
    const rows = page.getByRole('list', { name: 'Schedule of house designs' }).getByRole('button', { disabled: false });
    await expect(rows.first()).toBeVisible({ timeout: 15_000 });
    const row = rows.last();
    await row.scrollIntoViewIfNeeded();
    const covered = await row.evaluate((element) => {
      const r = element.getBoundingClientRect();
      return [0.25, 0.5, 0.75].flatMap((fx) => [0.25, 0.5, 0.75].flatMap((fy) => {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) return [];
        const top = document.elementFromPoint(x, y);
        return top && !element.contains(top) ? [{ x, y, covering: top.tagName }] : [];
      }));
    });
    expect(covered).toEqual([]);
    await row.click();
    await expect(page.getByRole('dialog', { name: /sign in to view full details/i })).toBeVisible();
  });
}

test('SQ-04: the money eye switch also hides and restores chart axis values', async ({ page }) => {
  await signInAs(page, 'owner', /\/owner/);
  const chart = page.getByRole('img', { name: /^Payments received per month:/ });
  await expect(chart).toBeVisible();
  await chart.scrollIntoViewIfNeeded();
  const ticks = chart.locator('.recharts-yAxis .recharts-cartesian-axis-tick-value');
  await expect(ticks).toHaveCount(0);
  await page.getByRole('button', { name: 'Show amounts', exact: true }).click();
  await expect.poll(() => ticks.count()).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Hide amounts', exact: true }).click();
  await expect(ticks).toHaveCount(0);
  await expect(chart).toHaveAttribute('aria-label', /PHP \*\*\*\*\*\*/);
});

for (const role of ['owner', 'director'] as const) {
  for (const width of [360, 1280]) {
    test(`SQ-05: ${role} staff metadata has AA dark contrast at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signInAs(page, role, new RegExp('/' + role));
      await page.evaluate(() => localStorage.setItem('philview-dark-mode', 'true'));
      await page.goto(role === 'owner' ? '/owner' : '/director/management');
      await expect(page.locator('html')).toHaveClass(/dark/);
      await expect(page.locator('main').getByRole('heading', { level: 1 })).toBeVisible();
      // The heading appears before the asynchronous activity feed. Measure the actual
      // metadata that failed QA, rather than passing while those records are still loading.
      await expect(page.locator('main div[class*="tracking-[0.18em]"][class*="gap-x-3"]').first()).toBeVisible({ timeout: 15_000 });
      await page.addScriptTag({ path: join(process.cwd(), 'node_modules/axe-core/axe.min.js') });
      const violations = await page.evaluate(async () => {
        const axe = (window as unknown as { axe: { run: (context: unknown, options: unknown) => Promise<{ violations: Array<{ id: string; nodes: Array<{ target: string[]; failureSummary?: string }> }> }> } }).axe;
        const result = await axe.run({ include: [['main']] }, { runOnly: { type: 'rule', values: ['color-contrast'] } });
        return result.violations;
      });
      expect(violations).toEqual([]);
    });
  }
}
