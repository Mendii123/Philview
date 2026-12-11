import { test, expect } from '@playwright/test';
import { waitForAppReady } from './helpers/session';

for (const width of [390, 846]) {
  test(`showcase cards stay beneath the floating download dock at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 743 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await waitForAppReady(page);
    await expect(page.getByRole('button', { name: 'Open Philip, the AI chat assistant' }))
      .toBeVisible({ timeout: 15_000 });
    const carousel = page.locator('[aria-roledescription="carousel"]');
    await carousel.getByRole('button', { name: 'Show step 3: Send it to PMDI for review' }).click();
    const slide = carousel.locator('[aria-roledescription="slide"][aria-hidden="false"]');
    await expect(slide).toHaveAttribute('aria-label', '3 of 3: Send it to PMDI for review');
    await expect(slide.getByRole('heading').locator('..')).toHaveCSS('opacity', '1');
    const dock = page.getByRole('complementary', { name: 'Get the Philview Android app' });
    await expect(dock).toBeVisible();
    const before = (await slide.boundingBox())!, floating = (await dock.boundingBox())!;
    await page.evaluate(delta => scrollBy(0, delta), before.y + before.height - (floating.y + floating.height / 2));
    const card = (await slide.boundingBox())!, app = (await dock.boundingBox())!;
    const left = Math.max(card.x, app.x), right = Math.min(card.x + card.width, app.x + app.width);
    const top = Math.max(card.y, app.y), bottom = Math.min(card.y + card.height, app.y + app.height);
    // Require an actual overlap: a visible dock elsewhere on the page cannot pass this regression.
    expect(right - left).toBeGreaterThan(4);
    expect(bottom - top).toBeGreaterThan(4);
    const point = { x: (left + right) / 2, y: (top + bottom) / 2 };
    for (const dark of [false, true]) {
      await page.evaluate(enabled => document.documentElement.classList.toggle('dark', enabled), dark);
      await page.screenshot({ path: info.outputPath(`showcase-dock-${width}-${dark ? 'dark' : 'light'}.png`) });
      expect(await dock.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), point)).toBe(true);
    }
    // The local card ordering and carousel navigation must still work after the layer fix.
    await carousel.getByRole('button', { name: 'Next feature' }).click();
    await expect(carousel.locator('[aria-roledescription="slide"][aria-hidden="false"]'))
      .toHaveAttribute('aria-label', '1 of 3: Place the house in your space');
  });
}
