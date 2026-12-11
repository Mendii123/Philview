import { test, expect } from '@playwright/test';
import { PhilipDemoSession } from './helpers/philip-session';
import { waitForAppReady } from './helpers/session';

for (const reduced of [false, true]) test(`new replies reveal progressively; reduced motion ${reduced}`, async ({ page }) => {
  const demo = await PhilipDemoSession.create();
  const ledger = await demo.open(page);
  const question = `QA word reveal ${reduced ? 'reduced' : 'normal'} 2026-11-04`;
  const reply = 'This sample reply checks the presentation without calling a model. ' + 'The complete answer remains saved while its words appear on screen. '.repeat(20);
  try {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.route('**/api/chat', route => route.fulfill({ json: { reply, actions: [], degraded: false } }));
    await page.goto('/properties'); await waitForAppReady(page);
    await page.getByRole('button', { name: 'Open Philip, the AI chat assistant' }).click();
    const input = page.getByRole('textbox', { name: 'Message Philip' });
    await expect(input).toBeVisible();
    await expect(page.getByText('Loading conversation…', { exact: true })).toHaveCount(0);
    await input.fill(question); await input.press('Enter');
    const text = page.locator('[data-philip-reply-text]').last();
    if (reduced) {
      await expect(text).toHaveText(reply);
      await expect(page.getByRole('button', { name: 'Show full reply', exact: true })).toHaveCount(0);
    } else {
      const skip = page.getByRole('button', { name: 'Show full reply', exact: true });
      await expect(skip).toBeVisible();
      const partial = await text.innerText();
      expect(partial.length).toBeGreaterThan(0); expect(partial.length).toBeLessThan(reply.length);
      await skip.click(); await expect(text).toHaveText(reply);
    }
    await expect.poll(() => demo.hasReply(reply, ledger.original), { timeout: 15_000 }).toBe(true);
    await page.reload(); await waitForAppReady(page);
    // History is complete on arrival, without replaying the animation.
    await page.getByRole('button', { name: 'Open Philip, the AI chat assistant' }).click();
    await expect(page.locator('[data-philip-reply-text]').last()).toHaveText(reply);
    await expect(page.getByRole('button', { name: 'Show full reply', exact: true })).toHaveCount(0);
    if (!reduced) {
      const composer = page.getByRole('textbox', { name: 'Message Philip' });
      await composer.fill(question + ' natural completion'); await composer.press('Enter');
      await expect(page.getByRole('button', { name: 'Show full reply', exact: true })).toBeVisible();
      const viewport = page.locator('[data-slot="scroll-area-viewport"]').last();
      await viewport.evaluate(el => { el.scrollTop = 0; });
      await expect(page.getByRole('button', { name: 'Show full reply', exact: true })).toHaveCount(0, { timeout: 9000 });
      await expect(page.locator('[data-philip-reply-text]').last()).toHaveText(reply);
      expect(await viewport.evaluate(el => el.scrollTop)).toBeLessThanOrEqual(1);
    }
  } finally {
    await page.close();
    await demo.cleanup(ledger.original, ledger.started, new Set([question, question + ' natural completion', reply]));
    await demo.close();
  }
});
