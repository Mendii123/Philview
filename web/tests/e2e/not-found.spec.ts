import { test, expect } from '@playwright/test';
import { signInAs } from './helpers/session';

/**
 * Unknown URLs used to redirect silently to "/" (anonymous) or the user's dashboard (signed in),
 * so a mistyped or stale link looked like the site had ignored the visitor (2026-09-26 UI audit).
 * They now render a 404 at the URL the visitor asked for. A WRONG-ROLE URL is different -- that is
 * access control, and it must still bounce to the user's own dashboard.
 */
test.describe('404 page', () => {
  test('anonymous visitor sees a 404 at the URL they typed', async ({ page }) => {
    // A real 404 status, not a soft 404: a 200 tells crawlers the mistyped URL is a page.
    const response = await page.goto('/does-not-exist');
    expect(response?.status()).toBe(404);
    await expect(page.locator('main').getByRole('heading', { level: 1, name: /page not found/i })).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/does-not-exist$/);
    await expect(page).toHaveTitle('Page not found · Philview');
  });

  test('signed-in client sees the 404 too, and a wrong-role URL still redirects', async ({ page }) => {
    await signInAs(page, 'client', /\/client/);
    // Control: on a real page the current nav item is marked.
    await expect(page.locator('nav a[aria-current="page"]')).toHaveText('Dashboard');
    await page.goto('/does-not-exist');
    await expect(page.locator('main').getByRole('heading', { level: 1, name: /page not found/i })).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/does-not-exist$/);
    // The 404 is no nav item's page -- Dashboard used to stay lit above "Page not found".
    await expect(page.locator('nav [aria-current="page"]')).toHaveCount(0);
    await page.goto('/broker');
    await expect(page).toHaveURL(/\/client$/, { timeout: 15_000 });
  });
});
