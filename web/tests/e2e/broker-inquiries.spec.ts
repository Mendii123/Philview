import { test, expect } from '@playwright/test';
import { signInAs } from './helpers/session';

test.describe('Broker inquiry management', () => {
  test('broker can sign in and see inquiries', async ({ page }) => {
    await signInAs(page, 'broker', /\/broker/);
    await page.goto('/broker/inquiries');

    // Q33: this file's only real assertion used to be
    //   expect(page.getByText(/inquiry|inquiries|no inquiries/i).first()).toBeVisible()
    // which matched the sidebar's "Inquiries" nav link (`appRoutes.ts:162`) rendered outside
    // <main>, so it passed against a blank inquiries page — the same defect as
    // client-balance's. The `expect(page.locator('body')).toBeVisible()` above it was
    // vacuous: <body> is always visible.
    const main = page.locator('main');

    // The page h1 is also "Inquiries", but scoping to <main> and requiring a level-1 heading
    // excludes the nav link, which is neither.
    await expect(
      main.getByRole('heading', { level: 1, name: /^inquiries$/i }),
    ).toBeVisible({ timeout: 10_000 });

    // Either real inquiry rows or an explicit empty state — both are valid outcomes
    // depending on seeded data, but "neither" means the view did not render.
    const emptyState = main.getByText(/no inquiries/i);
    const inquiryCard = main.getByText(/respond to inquiry|new|in progress|resolved/i).first();
    await expect(emptyState.or(inquiryCard)).toBeVisible({ timeout: 10_000 });
  });
});
