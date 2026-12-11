import { expect, type Page } from '@playwright/test';
import { installTestSecurityCheck, isLocalTestPage, TEST_CHECK_LABEL } from './security-check';

/**
 * Wait until the page is LIVE: React has hydrated and auth has resolved.
 *
 * Since Q74 every public route is server-rendered with its real body, so its buttons, rows and
 * inputs exist in the DOM before React attaches a single handler -- a click or a keystroke in that
 * window is simply lost (seen in CI: "Map View" clicked, nothing opened; a search typed, no filter).
 * `AppShell` marks its root `data-auth-pending` while auth is resolving and drops it once it has,
 * which can only happen after hydration, so "no element carries it" means "safe to interact".
 * Routes that still serve only the loading card (`/login`, role routes) never carry it, so this
 * returns at once there.
 */
export async function waitForAppReady(page: Page): Promise<void> {
  await expect(page.locator('[data-auth-pending]')).toHaveCount(0, { timeout: 15_000 });
}

/**
 * Demo credentials for the E2E suite, in one place (Q33).
 *
 * Each reads its `E2E_*` override with `??`, which falls back **only on `undefined`** — an
 * empty string is kept as-is. That is deliberate and load-bearing: CI must leave these unset
 * rather than map them to GitHub secrets, because **GitHub substitutes an empty string for an
 * unset secret**, and `""` would then win over the working demo default and break every
 * sign-in. See Q29. Do not "helpfully" wire these into `ci.yml`.
 */
export const CREDENTIALS = {
  client: {
    email: process.env.E2E_CLIENT_EMAIL ?? 'demo+client@philview.local',
    password: process.env.E2E_CLIENT_PASSWORD ?? 'PhilviewDemoClient123!',
  },
  accountant: {
    email: process.env.E2E_ACCOUNTANT_EMAIL ?? 'demo+accountant@philview.local',
    password: process.env.E2E_ACCOUNTANT_PASSWORD ?? 'PhilviewDemoAccountant123!',
  },
  owner: {
    email: process.env.E2E_OWNER_EMAIL ?? 'demo+owner@philview.local',
    password: process.env.E2E_OWNER_PASSWORD ?? 'PhilviewDemoOwner123!',
  },
  director: {
    email: process.env.E2E_DIRECTOR_EMAIL ?? 'demo+director@philview.local',
    password: process.env.E2E_DIRECTOR_PASSWORD ?? 'PhilviewDemoDirector123!',
  },
  broker: {
    email: process.env.E2E_BROKER_EMAIL ?? 'demo+broker@philview.local',
    password: process.env.E2E_BROKER_PASSWORD ?? 'PhilviewDemoBroker123!',
  },
  marketing: {
    email: process.env.E2E_MARKETING_EMAIL ?? 'demo+marketing@philview.local',
    password: process.env.E2E_MARKETING_PASSWORD ?? 'PhilviewDemoMarketing123!',
  },
} as const;

/**
 * Fill and submit the sign-in form.
 *
 * **Does not wait for navigation.** Roles land on different dashboards, and one caller
 * (`auth.spec.ts`) deliberately asserts on a *failed* sign-in that never navigates at all, so
 * each test awaits its own `waitForURL`.
 *
 * Selector notes, which are the reason this exists rather than five copies:
 * - `#email` / `#password` rather than `getByLabel(/password/i)`, which is ambiguous under
 *   strict mode because it also matches the "Show password" toggle.
 * - `form button[type="submit"]` rather than `getByRole('button', {name:/sign in/i})`, which
 *   matches the mode-toggle tab as well as the submit button. The login form is a real
 *   `<form>` (`AuthPage.tsx:738`), so scoping to it is unambiguous.
 *
 * Neither ambiguity came from the AuthPage redesign — the toggle's aria-label predates these
 * specs by two months (`a391291`, 2026-04-15 vs `311c671`, 2026-06-16). Date a selector before
 * blaming the newest change.
 */
export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await installTestSecurityCheck(page);
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  if (isLocalTestPage(page)) await page.getByRole('checkbox', {name:TEST_CHECK_LABEL}).check();
  await page.locator('form button[type="submit"]').click();
}

/**
 * Sign in and wait for the role's dashboard to load.
 *
 * Prefer this over `signIn` + a hand-written `waitForURL` when the test's subject is what
 * comes *after* login rather than login itself.
 */
export async function signInAs(
  page: Page,
  role: keyof typeof CREDENTIALS,
  landingUrl: RegExp,
): Promise<void> {
  const { email, password } = CREDENTIALS[role];
  await signIn(page, email, password);
  await page.waitForURL(landingUrl, { timeout: 15_000 });
}
