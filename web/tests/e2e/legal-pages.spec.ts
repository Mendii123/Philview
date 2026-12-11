import { test, expect } from '@playwright/test';

// Read-only, like the rest of the suite: nothing here writes Firestore.

test.describe('Legal pages', () => {
  test('Terms page shows its title and version line, no draft notice, and a clickable email', async ({ page }) => {
    await page.goto('/terms');
    await expect(page.getByRole('heading', { level: 1, name: 'Terms and Conditions' })).toBeVisible();
    await expect(page.getByText(/^Version \d+\.\d+\.\d+ · Last updated \d{4}-\d{2}-\d{2}$/)).toBeVisible();
    // Final since team QA 2026-10-26: the partner sent the approved text.
    await expect(page.getByText('Draft — pending review by Philstar Marketing & Development Inc.')).toHaveCount(0);
    await expect(page.locator('main a[href="mailto:inquiries@philstarmarketing.com.ph"]').first()).toBeVisible();
  });

  test('the footer links between the three documents', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
    await page.locator('footer').getByRole('link', { name: 'Cookie Policy' }).click();
    await expect(page).toHaveURL(/\/cookies$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Cookie Policy' })).toBeVisible();
  });

  test('the sign-in form links to the Terms and Privacy Policy in a new tab', async ({ page }) => {
    await page.goto('/login');
    // Located by href, not by name: when a reCAPTCHA site key is set, RecaptchaDisclosure adds a
    // second "Privacy Policy" link (Google's), which a name locator would also match.
    const terms = page.locator('a[href="/terms"]');
    const privacy = page.locator('a[href="/privacy"]');
    await expect(terms).toHaveText('Terms and Conditions');
    await expect(terms).toHaveAttribute('target', '_blank');
    await expect(privacy).toHaveText('Privacy Policy');
    await expect(privacy).toHaveAttribute('target', '_blank');
  });
});

test.describe('Cookie consent banner', () => {
  // A first-time visitor: override the config's pre-decided choice.
  test.use({ storageState: { cookies: [], origins: [] } });

  test('asks a first-time visitor and remembers a rejection across a reload', async ({ page }) => {
    await page.goto('/');
    const banner = page.getByRole('dialog', { name: 'Cookie consent' });
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Reject' }).click();
    await expect(banner).toBeHidden();

    await page.reload();
    // The banner is client-only: asserting "hidden" before hydration would pass vacuously, so
    // give hydration time first (the first-visit case above proves the banner does render).
    await page.waitForTimeout(2_000);
    await expect(banner).toBeHidden();
  });

  test('"Cookie settings" in the footer reopens it', async ({ page }) => {
    await page.goto('/cookies');
    const banner = page.getByRole('dialog', { name: 'Cookie consent' });
    await banner.getByRole('button', { name: 'Reject' }).click();
    await expect(banner).toBeHidden();
    await page.locator('footer').getByRole('button', { name: 'Cookie settings' }).click();
    await expect(banner).toBeVisible();
  });
});
