import { test, expect } from '@playwright/test';
import { signInAs } from './helpers/session';

test.describe('Client balance view', () => {
  test('client can sign in and view their balance', async ({ page }) => {
    await signInAs(page, 'client', /\/client/);
    await page.goto('/client/balance');

    // Everything below is scoped to <main> (AppShell.tsx:393). That is the whole point of
    // this file's rewrite (Q33).
    //
    // The previous assertion was:
    //   expect(page.getByText(/balance|amount due|monthly/i).first()).toBeVisible()
    //
    // The client's sidebar carries a nav link labelled literally "Balance"
    // (`appRoutes.ts:166`), rendered *outside* <main> and above it — so `.first()` matched
    // the navigation and this test passed against a completely blank balance page. It could
    // not fail for the reason it existed. Page-wide `getByText(...).first()` is the smell.
    const main = page.locator('main');

    // The h1 is the strongest single signal: "Account Balance" is not the nav label
    // ("Balance"), so this cannot be satisfied by chrome.
    await expect(
      main.getByRole('heading', { level: 1, name: /account balance/i }),
    ).toBeVisible({ timeout: 10_000 });

    // The balance card and its summary rows — these only exist once the client dashboard
    // has actually rendered the balance view.
    await expect(main.getByText(/current balance/i)).toBeVisible();
    await expect(main.getByText(/total credits/i)).toBeVisible();
    await expect(main.getByText(/monthly due/i)).toBeVisible();

    // At least one real formatted amount. `formatCurrency` renders "PHP 1,234"
    // (`src/lib/currency.ts:11`), so this proves a number was rendered rather than a
    // skeleton or an empty card — the balance may legitimately be zero, hence matching the
    // format rather than a value.
    await expect(main.getByText(/PHP\s[\d,]/).first()).toBeVisible();
  });
});
