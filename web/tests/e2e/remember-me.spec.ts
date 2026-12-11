import { test, expect, chromium } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CREDENTIALS } from './helpers/session';
import { installTestSecurityCheck, isLocalTestPage, TEST_CHECK_LABEL } from './helpers/security-check';

test.use({trace:'off'});

/**
 * "Keep me signed in for 7 days" across a REAL browser restart -- a new page in the same context
 * proves nothing, because the in-memory session outlives it. A persistent profile is closed and
 * reopened, which is what a customer closing Chrome does. Read-only: it signs in and navigates.
 *
 * Checked: the dashboard reopens signed in. Unchecked: the session ended with the browser.
 */
for (const remember of [true, false]) {
  test(`remember me ${remember ? 'checked keeps' : 'unchecked ends'} the session across a restart`, async () => {
    const baseURL = test.info().project.use.baseURL ?? 'http://localhost:3000';
    const profile = mkdtempSync(join(tmpdir(), 'pv-remember-'));
    try {
      let ctx = await chromium.launchPersistentContext(profile);
      let page = ctx.pages()[0] ?? (await ctx.newPage());
      await installTestSecurityCheck(page);
      await page.goto(`${baseURL}/login`);
      await page.locator('#email').fill(CREDENTIALS.client.email);
      await page.locator('#password').fill(CREDENTIALS.client.password);
      const box = page.locator('#rememberMe');
      if ((await box.isChecked()) !== remember) await box.click();
      if (isLocalTestPage(page)) await page.getByRole('checkbox', {name:TEST_CHECK_LABEL}).check();
      await page.locator('form button[type="submit"]').click();
      await page.waitForURL(/\/client/, { timeout: 20_000 });
      await ctx.close();

      ctx = await chromium.launchPersistentContext(profile);
      page = ctx.pages()[0] ?? (await ctx.newPage());
      await page.goto(`${baseURL}/client`);
      if (remember) {
        await expect(page).toHaveURL(/\/client/, { timeout: 20_000 });
        await expect(page.getByRole('button', { name: /open account menu/i })).toBeVisible({ timeout: 20_000 });
      } else {
        await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
      }
      await ctx.close();
    } finally {
      rmSync(profile, { recursive: true, force: true });
    }
  });
}
