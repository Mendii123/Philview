import { test, expect, type Page } from '@playwright/test';
import { join } from 'node:path';
import { signInAs } from './helpers/session';

/**
 * The regression net for the 2026-09-26 UI audit (PR B). Read-only: it navigates and inspects,
 * never submits. For every public route and a page per signed-in role, at phone and desktop:
 *
 * - axe (WCAG 2.0/2.1 A + AA) reports nothing `serious` or `critical`;
 * - the page body never scrolls sideways;
 * - exactly one `main` and one `h1`;
 * - the tab title is the route's own, not the brand default (home excepted).
 *
 * axe-core is a pinned devDependency and is injected from node_modules -- no CDN, so the CSP is
 * not involved and the check works offline.
 */
const AXE_PATH = join(process.cwd(), 'node_modules', 'axe-core', 'axe.min.js');
const BRAND_TITLE = 'Philview | Philstar Marketing & Development';

test.setTimeout(180_000);

async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
  await page.waitForTimeout(1_500);
}

async function audit(page: Page, route: string): Promise<string[]> {
  const problems: string[] = [];
  // Audit the RESTING state: a pointer left over a control by an earlier click (sign-in, resize)
  // puts it mid hover-transition, and axe then samples a colour that is neither state.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 1) problems.push(`${route}: page scrolls sideways by ${overflow}px`);
  const mains = await page.locator('main').count();
  const h1s = await page.locator('h1:visible').count();
  if (mains !== 1) problems.push(`${route}: ${mains} <main> elements`);
  if (h1s !== 1) problems.push(`${route}: ${h1s} visible <h1> elements`);
  // `route` may carry a label ("/ (dark)", "/client @390"); the home exception is on the path.
  if (route.split(' ')[0] !== '/' && (await page.title()) === BRAND_TITLE) problems.push(`${route}: default <title>`);
  // A <footer> inside <main> is not a contentinfo landmark (final review a8).
  if (await page.locator('main footer').count()) problems.push(`${route}: a <footer> inside <main>`);
  await page.addScriptTag({ path: AXE_PATH });
  const violations = await page.evaluate(async () => {
    type Violation = { id: string; impact: string | null; nodes: Array<{ target: string[] }> };
    const w = window as unknown as { axe: { run: (ctx: object, opts: object) => Promise<{ violations: Violation[] }> } };
    // Google Maps' own controls and tiles are a third-party widget we do not render or style.
    const r = await w.axe.run(
      // The calendar GRID is react-big-calendar's markup (its month view emits aria-required-children in
      // months with a sixth week row, 2026-10-29); the toolbar is ours. Same line as touch-targets.spec.ts.
      { include: [['body']], exclude: [['.gm-style'], ['gmp-advanced-marker'], ['.rbc-month-view'], ['.rbc-time-view'], ['.rbc-agenda-view']] },
      { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } },
    );
    return r.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id} x${v.nodes.length} (${v.nodes[0]?.target.join(' ')})`);
  });
  for (const v of violations) problems.push(`${route}: axe ${v}`);
  return problems;
}

const PUBLIC = ['/', '/features', '/our-story', '/featured-projects', '/buyers-guide', '/articles', '/faqs', '/contact', '/properties', '/login', '/terms', '/privacy', '/cookies', '/does-not-exist'];

// Dark mode is the same audit with the app's own toggle pre-set (final review a9): the dark
// tokens (--annotation-ink, --surface-deep, the calendar overrides) were never measured.
test('public routes pass the UI audit in dark mode', async ({ page }) => {
  await page.addInitScript(() => {
    try { window.localStorage.setItem('philview-dark-mode', 'true'); } catch { /* private mode */ }
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const problems: string[] = [];
  for (const route of PUBLIC) {
    await page.goto(route);
    await settle(page);
    if (!(await page.evaluate(() => document.documentElement.classList.contains('dark')))) {
      problems.push(`${route}: dark mode did not apply`);
      continue;
    }
    problems.push(...(await audit(page, `${route} (dark)`)));
  }
  expect(problems).toEqual([]);
});

for (const width of [390, 1440]) {
  test(`public routes pass the UI audit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const problems: string[] = [];
    for (const route of PUBLIC) {
      await page.goto(route);
      await settle(page);
      problems.push(...(await audit(page, route)));
    }
    expect(problems).toEqual([]);
  });
}

const ROLE_PAGES: Array<{ role: 'client' | 'broker' | 'accountant' | 'marketing' | 'owner' | 'director'; landing: RegExp; routes: string[] }> = [
  { role: 'client', landing: /\/client/, routes: ['/client', '/client/properties', '/client/balance', '/client/appointments', '/client/inquiries', '/client/documents'] },
  { role: 'broker', landing: /\/broker/, routes: ['/broker', '/broker/inquiries'] },
  { role: 'accountant', landing: /\/accountant/, routes: ['/accountant', '/accountant/properties'] },
  { role: 'marketing', landing: /\/marketing/, routes: ['/marketing', '/marketing/calendar'] },
  { role: 'owner', landing: /\/owner/, routes: ['/owner', '/owner/approvals'] },
  { role: 'director', landing: /\/director/, routes: ['/director', '/director/interior-approvals'] },
];

for (const { role, landing, routes } of ROLE_PAGES) {
  test(`${role} pages pass the UI audit`, async ({ page }) => {
    await signInAs(page, role, landing);
    const problems: string[] = [];
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of routes) {
        await page.goto(route);
        await settle(page);
        problems.push(...(await audit(page, `${route} @${width}`)));
      }
    }
    expect(problems).toEqual([]);
  });
}
