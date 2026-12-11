import { test, expect } from '@playwright/test';
import { signInAs } from './helpers/session';

test.describe('Client appointment booking', () => {
  test.beforeEach(async ({ page }) => {
    // Q33: the sign-in block moved to ./helpers/session, which also carries the note on why
    // the loose label/role locators are ambiguous and why that was never a redesign
    // regression.
    await signInAs(page, 'client', /\/client/);
  });

  test('appointment form opens and the date picker takes a weekday only', async ({ page }) => {
    await page.goto('/client/appointments');

    // Open the appointment form. Unconditional on purpose: the button is always
    // rendered on this page, so a guarded click would let the test pass silently
    // if it ever disappeared.
    await page.getByRole('button', { name: /schedule new appointment/i }).click();

    // Team QA 2026-10-25: Preferred Date is a calendar (AppointmentDatePicker), not a native
    // date input, so weekends and past days can be disabled.
    const dateButton = page.locator('#appointment-date');
    await expect(dateButton).toBeVisible({ timeout: 5_000 });
    await dateButton.click();

    const grid = page.getByRole('grid');
    await expect(grid).toBeVisible();
    // Every Saturday and Sunday cell is disabled (columns 1 and 7 of each week row).
    const weekendButtons = grid.locator('tr td:first-child button, tr td:last-child button');
    expect(await weekendButtons.count()).toBeGreaterThan(0);
    for (const button of await weekendButtons.all()) await expect(button).toBeDisabled();

    // Pick the first enabled day; the field then shows it and the calendar closes.
    await grid.locator('button:not([disabled])').first().click();
    await expect(grid).toBeHidden();
    await expect(dateButton).not.toHaveText(/select a date/i);
  });
});
