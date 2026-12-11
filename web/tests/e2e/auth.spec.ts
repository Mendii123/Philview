import { test, expect } from '@playwright/test';
import { CREDENTIALS, signIn } from './helpers/session';
import { installTestSecurityCheck } from './helpers/security-check';

test.use({trace:'off'});
test.beforeEach(async ({page}) => { await installTestSecurityCheck(page); });

// Q33: the local copy of signIn and the hardcoded credentials moved to ./helpers/session,
// which four other spec files had each duplicated. This file's copy also used the looser
// `button[type="submit"]` where the others used `form button[type="submit"]`; the shared
// helper standardises on the scoped one.
const CLIENT = CREDENTIALS.client;
const ACCOUNTANT = CREDENTIALS.accountant;
const OWNER = CREDENTIALS.owner;

// ─────────────────────────────────────────────────────────────────────────────
// Sign in
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Auth — sign in', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
  });

  test('login page shows email, password, and submit button', async ({ page }) => {
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('valid client credentials redirect to /client dashboard', async ({ page }) => {
    await signIn(page, CLIENT.email, CLIENT.password);
    await page.waitForURL(/\/client/, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/client/);
  });

  test('valid accountant credentials redirect to /accountant dashboard', async ({ page }) => {
    await signIn(page, ACCOUNTANT.email, ACCOUNTANT.password);
    await page.waitForURL(/\/accountant/, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/accountant/);
  });

  test('valid owner credentials redirect to /owner dashboard', async ({ page }) => {
    await signIn(page, OWNER.email, OWNER.password);
    await page.waitForURL(/\/owner/, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/owner/);
  });

  test('wrong password shows "Unable to sign in" error', async ({ page }) => {
    await signIn(page, CLIENT.email, 'WrongPassword999!');
    await expect(page.getByText('Unable to sign in')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/email or password is incorrect/i)).toBeVisible();
  });

  test('non-existent email shows "Unable to sign in" error', async ({ page }) => {
    await signIn(page, 'nobody@doesnotexist.example.invalid', 'SomePass999!');
    await expect(page.getByText('Unable to sign in')).toBeVisible({ timeout: 10_000 });
  });

  test('empty email/password shows "Missing credentials" error', async ({ page }) => {
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText('Missing credentials')).toBeVisible({ timeout: 5_000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Sign up form (UI behaviour only — no real account created)
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Auth — sign up form', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    // Switch to signup via the "Create account" tab (first match — the tab button,
    // before the submit button which also says "Create account" after mode switches)
    await page.getByRole('button', { name: /create account/i }).first().click();
  });

  test('signup mode shows first name, last name, and confirm password fields', async ({ page }) => {
    await expect(page.locator('#firstName')).toBeVisible();
    await expect(page.locator('#lastName')).toBeVisible();
    await expect(page.locator('#confirmPassword')).toBeVisible();
  });

  test('password requirements list appears while typing in password field', async ({ page }) => {
    await page.locator('#password').fill('weak');
    await expect(page.getByText('At least 8 characters')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText('One uppercase letter')).toBeVisible();
  });

  test('met requirements are highlighted when password is strong', async ({ page }) => {
    await page.locator('#password').fill('StrongPass1!');
    await expect(page.getByText('One number')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText(/one symbol/i)).toBeVisible();
  });

  test('mismatched passwords show "Passwords do not match" error', async ({ page }) => {
    await page.locator('#email').fill('test@example.com');
    await page.locator('#firstName').fill('Test');
    await page.locator('#lastName').fill('User');
    await page.locator('#password').fill('ValidPass123!');
    await page.locator('#confirmPassword').fill('DifferentPass999!');
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText('Passwords do not match')).toBeVisible({ timeout: 5_000 });
  });

  test('missing name fields show "Incomplete registration details" error', async ({ page }) => {
    await page.locator('#email').fill('test@example.com');
    await page.locator('#password').fill('ValidPass123!');
    await page.locator('#confirmPassword').fill('ValidPass123!');
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText('Incomplete registration details')).toBeVisible({ timeout: 5_000 });
  });

  test('switching back to sign in hides signup-only fields', async ({ page }) => {
    // In signup mode the "Sign in" tab button is the only element with that text
    await page.getByRole('button', { name: /^sign in$/i }).click();
    await expect(page.locator('#firstName')).not.toBeVisible();
    await expect(page.locator('#confirmPassword')).not.toBeVisible();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Forgot password flow
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Auth — forgot password', () => {
  test('clicking "Forgot password?" shows the reset form', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /forgot password/i }).click();
    await expect(page.getByText(/reset your password/i)).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('#resetEmail')).toBeVisible();
    await expect(page.getByRole('button', { name: /send reset link/i })).toBeVisible();
  });

  test('"Back to sign in" exits the reset form', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /forgot password/i }).click();
    await page.getByRole('button', { name: /back to sign in/i }).click();
    await expect(page.locator('#email')).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('#password')).toBeVisible();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Profile settings accessible after login
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Auth — profile settings', () => {
  // Q33: both assertions below were the same toothless shape as client-balance's.
  // `getByText(/profile|display name|email/i).first()` matched the sidebar's "Profile" nav
  // link (`appRoutes.ts` gives every role a `profile: "Profile"` entry), which renders
  // outside <main> — so these passed against a blank profile page. Now scoped to <main> and
  // anchored on the real h1, "Profile Settings" (`ProfileSettingsPage.tsx:154`), which is
  // not the nav label.
  test('client can navigate to their profile settings', async ({ page }) => {
    await signIn(page, CLIENT.email, CLIENT.password);
    await page.waitForURL(/\/client/, { timeout: 15_000 });
    await page.goto('/client/profile');
    const main = page.locator('main');
    await expect(
      main.getByRole('heading', { level: 1, name: /profile settings/i })
    ).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(/account information/i)).toBeVisible();
  });

  test('accountant can navigate to their profile settings', async ({ page }) => {
    await signIn(page, ACCOUNTANT.email, ACCOUNTANT.password);
    await page.waitForURL(/\/accountant/, { timeout: 15_000 });
    await page.goto('/accountant/profile');
    const main = page.locator('main');
    await expect(
      main.getByRole('heading', { level: 1, name: /profile settings/i })
    ).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(/account information/i)).toBeVisible();
  });
});
