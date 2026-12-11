import { test, expect, type Page } from '@playwright/test';
import { signInAs } from './helpers/session';

/**
 * Every tappable control is at least 44 x 44 CSS px on a touch screen.
 *
 * The 2026-09-26 UI audit counted 19-65 controls under 44 px on every phone view (footer links 16 px
 * tall, the menu button 36 px, row actions, chips). 44 px is the floor the design already applies on
 * Android; on web it is applied under `(pointer: coarse)` only, so desktop density is unchanged.
 *
 * Exempt, deliberately: links INSIDE running text (WCAG 2.5.8's inline exception), visually hidden
 * elements, a checkbox/switch whose <label> is also tappable, and third-party widgets we do not
 * render (Google Maps internals, the calendar grid owned by react-big-calendar).
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
test.setTimeout(120_000);

// Firestore keeps a listen channel open, so `networkidle` may never settle: bound the wait.
const settle = async (page: Page) => {
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(1_500);
};

async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // `label[for]` because FileInput's visible target is its <label> (final review a3).
    const sel = 'a[href],button,[role="button"],[role="tab"],[role="checkbox"],[role="switch"],input:not([type="hidden"]),select,textarea,[role="combobox"],label[for]';
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (!r.width || !r.height || st.visibility === 'hidden' || st.display === 'none') continue;
      // The calendar GRID (month cells, time slots) is the library's; its toolbar is ours (a6).
      if (el.closest('.sr-only, [aria-hidden="true"], .gm-style, gmp-advanced-marker, .rbc-month-view, .rbc-time-view, .rbc-agenda-view, model-viewer')) continue;
      // A label that is not a tap target of its own: checkbox/switch labels wrap text, and a
      // label for a text field sits above a full-size field.
      if (el.tagName === 'LABEL') {
        const target = document.getElementById(el.getAttribute('for') ?? '');
        if (!target || !(target as HTMLInputElement).type || (target as HTMLInputElement).type !== 'file') continue;
      }
      // A link that flows inside running text (display: inline) is WCAG 2.5.8's inline exception;
      // CSS min-height cannot apply to it either, which is the same line drawn the same way.
      if ((el.tagName === 'A' || el.tagName === 'BUTTON') && (st.display === 'inline' || el.closest('p, dd'))) continue;
      if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'file') continue; // visually hidden by FileInput
      const role = el.getAttribute('role');
      if ((role === 'checkbox' || role === 'switch' || (el as HTMLInputElement).type === 'checkbox') && el.id && document.querySelector(`label[for="${el.id}"]`)) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.tagName).trim().slice(0, 40);
        out.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    return out;
  });
}

const PUBLIC = ['/', '/features', '/faqs', '/contact', '/properties', '/login', '/terms'];

for (const route of PUBLIC) {
  test(`touch targets >= 44px on ${route}`, async ({ page }) => {
    await page.goto(route);
    await settle(page);
    expect(await smallTargets(page)).toEqual([]);
  });
}

test('touch targets >= 44px on the client dashboard pages', async ({ page }) => {
  await signInAs(page, 'client', /\/client/);
  const failures: string[] = [];
  for (const route of ['/client', '/client/properties', '/client/balance', '/client/appointments', '/client/inquiries']) {
    await page.goto(route);
    await settle(page);
    for (const s of await smallTargets(page)) failures.push(`${route}: ${s}`);
  }
  expect(failures).toEqual([]);
});

test('touch targets >= 44px on the marketing calendar toolbar (final review a6)', async ({ page }) => {
  await signInAs(page, 'marketing', /\/marketing/);
  await page.goto('/marketing/calendar');
  await settle(page);
  expect(await smallTargets(page)).toEqual([]);
});
