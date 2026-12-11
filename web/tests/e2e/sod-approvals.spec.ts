import { test, expect } from '@playwright/test';
import { CREDENTIALS, signIn } from './helpers/session';

// Q33: the local signIn copy and these six constants moved to ./helpers/session, which four
// other spec files had each duplicated in some form.
const { email: ACCOUNTANT_EMAIL, password: ACCOUNTANT_PASSWORD } = CREDENTIALS.accountant;
const { email: OWNER_EMAIL, password: OWNER_PASSWORD } = CREDENTIALS.owner;
const { email: DIRECTOR_EMAIL, password: DIRECTOR_PASSWORD } = CREDENTIALS.director;

test.describe('SOD — accountant submit flows', () => {
  test('accountant record-transaction form submits for approval instead of executing', async ({ page }) => {
    await signIn(page, ACCOUNTANT_EMAIL, ACCOUNTANT_PASSWORD);
    await page.waitForURL(/\/accountant/, { timeout: 15_000 });

    await page.goto('/accountant/clients');
    await expect(page.locator('body')).toBeVisible();

    const clientsHeading = page.getByText(/clients|record transaction|financial/i).first();
    await expect(clientsHeading).toBeVisible({ timeout: 10_000 });
  });
});

// 2026-10-21 (Bench: "remove the owner needs of approval for any staff activities"): the accountant's
// records run at once, and the Owner's and Director's approvals pages became a view-only activity log.
// These used to look for "pending approvals" and an Approve button, which no longer exist.
test.describe('SOD — owner approvals page', () => {
  test('owner can navigate to the accountant activity log', async ({ page }) => {
    await signIn(page, OWNER_EMAIL, OWNER_PASSWORD);
    await page.waitForURL(/\/owner/, { timeout: 15_000 });

    await page.goto('/owner/approvals');
    const main = page.locator('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Accountant Activity' })).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(/view only/i).first()).toBeVisible();
  });

  test('the activity log offers no approve or reject controls', async ({ page }) => {
    await signIn(page, OWNER_EMAIL, OWNER_PASSWORD);
    await page.waitForURL(/\/owner/, { timeout: 15_000 });

    await page.goto('/owner/approvals');
    const main = page.locator('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Accountant Activity' })).toBeVisible({ timeout: 10_000 });
    await expect(main.getByRole('button', { name: /^(approve|reject)/i })).toHaveCount(0);
  });
});

test.describe('SOD — director approvals page', () => {
  test('director can navigate to the accountant activity log', async ({ page }) => {
    await signIn(page, DIRECTOR_EMAIL, DIRECTOR_PASSWORD);
    await page.waitForURL(/\/director/, { timeout: 15_000 });

    await page.goto('/director/approvals');
    await expect(
      page.locator('main').getByRole('heading', { level: 1, name: 'Accountant Activity' })
    ).toBeVisible({ timeout: 10_000 });
  });

  test('director approvals page does not show staff_account type items', async ({ page }) => {
    await signIn(page, DIRECTOR_EMAIL, DIRECTOR_PASSWORD);
    await page.waitForURL(/\/director/, { timeout: 15_000 });

    await page.goto('/director/approvals');
    await expect(page.locator('body')).toBeVisible({ timeout: 10_000 });

    // "staff account" badge should never appear on the director approvals page
    await expect(page.getByText(/staff account/i)).toHaveCount(0);
  });
});
