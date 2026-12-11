import { test, expect } from '@playwright/test';
import { signInAs, waitForAppReady } from './helpers/session';

/**
 * Q56: the 3D-viewer test in this file was INERT and passing for weeks.
 *
 * It selected `[data-testid="property-card"]`, and there are **zero** `data-testid` attributes
 * anywhere in `src/` -- so `count() > 0` was always false, the body never ran, and the spec
 * reported green while asserting nothing. A test that cannot fail is worse than no test, because
 * it occupies the slot where a real one would be noticed as missing.
 *
 * The premise was wrong twice over: `PropertiesPage` defaults to `viewMode: 'schedule'`, so the
 * page does not render `PropertyCard` at all until you switch to Grid. The schedule's rows are
 * `<tr role="link">` (`PropertySchedule.tsx`), which is a user-facing selector and needs no test
 * id -- adding one would have pinned the wrong component.
 *
 * **Every guard is gone on purpose.** These run against real production Firebase. The model
 * test uses the named Le Top House fixture (Villa Hasen until it was sold, 2026-11-09): the catalogue also contains lot-only listings
 * without models, so the first available row is not a model fixture. A missing fixture MUST fail.
 */
test.describe('Public property browsing', () => {
  test('home page loads', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Philview/i);
  });

  test('properties page renders real listings, not just a body element', async ({ page }) => {
    await page.goto('/properties');
    await waitForAppReady(page);
    await expect(page.getByRole('button', { name: 'List View', exact: true })).toBeVisible();
    // The old version asserted `body` was visible, which is true of every page ever served.
    const rows = page.locator('tr[role="link"]');
    await expect(rows.first()).toBeVisible({ timeout: 15_000 });
    expect(await rows.count()).toBeGreaterThan(0);
  });

  test('signed out, a schedule row asks to sign in instead of opening the listing (QF-4)', async ({ page }) => {
    await page.goto('/properties');
    await waitForAppReady(page);
    const firstRow = page.locator('tr[role="link"]').first();
    await expect(firstRow).toBeVisible({ timeout: 15_000 });
    await firstRow.click();
    await expect(page.getByRole('dialog', { name: /sign in to view full details/i })).toBeVisible();
    await expect(page).toHaveURL(/\/properties$/);
  });

  test('3D viewer tab appears and renders a model-viewer', async ({ page }) => {
    // Signed in, a row opens the listing (signed out it asks to sign in, above).
    await signInAs(page, 'client', /\/client/);
    await page.goto('/properties');
    await waitForAppReady(page);
    const modelRow = page.getByRole('link', { name: /^Le Top House,/ });
    await expect(modelRow).toBeVisible({ timeout: 15_000 });
    await modelRow.click();
    await expect(page).toHaveURL(/\/properties\/[^/]+$/, { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Le Top House', exact: true })).toBeVisible();

    // `hasModel` in PropertyDetailPage adds this tab only for a model-bearing listing.
    // Assert both the tab and the viewer node; do not skip when the fixture is missing.
    const tab3d = page.getByRole('tab', { name: /3d|model/i });
    await expect(tab3d).toBeVisible({ timeout: 15_000 });
    await tab3d.click();
    await expect(page.locator('model-viewer')).toBeVisible({ timeout: 20_000 });
  });
});
