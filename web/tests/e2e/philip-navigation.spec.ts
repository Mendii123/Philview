import { test, expect, type Page } from '@playwright/test';
import { answerInstantly } from '../../src/lib/philip/instant';
import type { PhilipContext } from '../../src/lib/philip/context';
import { CLIENT_ACTION_NAMES, INSTANT_ACTION_NAMES } from '../../src/types/actions';
import { announceAction } from '../../src/lib/chatAnnouncements';
import { getRolePageIds } from '../../src/lib/appRoutes';
import { waitForAppReady } from './helpers/session';
import { PhilipDemoSession } from './helpers/philip-session';

test.setTimeout(60000);
test.use({ trace: 'off' }); // Authentication tokens remain in memory, out of traces.
const facts = {
  publicFacts: { catalogue: { state: 'loaded', data: [] }, lots: { state: 'loaded', data: [] } },
  account: { access: 'none', sections: {} }, focus: [], staleStamp: '',
  retrieval: { confident: false, top: null, passageIds: [] },
} as unknown as PhilipContext;
const targets = [...getRolePageIds('client'), 'home', 'our-story', 'featured-projects', 'buyers-guide', 'features', 'contact', 'faqs', 'terms', 'privacy', 'cookies', 'login', 'reset-password', 'verify-email', 'notifications', 'image_search', 'chat_history'];
const allowed = new WeakMap<Page, Set<string>>();
const replies = new WeakMap<Page, string>();

test.beforeEach(async ({ page }) => {
  allowed.set(page, new Set());
  // Real widget/router and deterministic composer; no model calls or business writes.
  await page.route('**/api/chat', async route => {
    const body = route.request().postDataJSON();
    const ctx = { ...facts, account: { ...facts.account, access: body.user?.role === 'client' ? 'verified' : 'none' } } as PhilipContext;
    const answer = await answerInstantly({ ctx, message: body.message, platform: 'web',
      navTargets: targets, actions: CLIENT_ACTION_NAMES, instantActions: INSTANT_ACTION_NAMES,
      currentPage: body.appState?.currentPage, history: body.history }, async () => ctx);
    expect(answer, body.message).not.toBeNull();
    allowed.get(page)!.add(body.message);
    allowed.get(page)!.add(answer!.reply);
    replies.set(page, answer!.reply);
    for (const action of answer!.actions) {
      const line = announceAction(action);
      if (line) allowed.get(page)!.add(line);
    }
    await route.fulfill({ json: { ...answer, action: answer!.actions[0] } });
  });
  await page.route('**/api/notify-role', () => { throw Error('Navigation must not send staff notifications'); });
});

for (const width of [360, 1280]) {
  test(`signed-out Philip asks for sign-in at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/properties');
    await waitForAppReady(page);
    await page.getByRole('button', { name: 'Open Philip, the AI chat assistant' }).click();
    await expect(page.getByText('Please sign in to chat with Philip.', { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Message Philip' })).toHaveCount(0);
  });
}

test.describe('signed-in customer navigation', () => {
  // One demo session and per-test cleanup avoid concurrent chat-history saves.
  test.describe.configure({ mode: 'serial' });
  let demo: PhilipDemoSession;
  const before = new WeakMap<Page, { original: Set<string>; started: number }>();
  test.beforeAll(async () => { demo = await PhilipDemoSession.create(); });
  test.afterAll(async () => { if (demo) await demo.close(); });
  test.beforeEach(async ({ page }) => {
    before.set(page, await demo.open(page));
    await page.goto('/client/properties');
    await waitForAppReady(page);
    await expect(page).toHaveURL(/\/client\/properties$/);
    await page.getByRole('button', { name: 'Open Philip, the AI chat assistant' }).click();
    await expect(page.getByRole('textbox', { name: 'Message Philip' })).toBeVisible();
    await expect(page.getByText('Loading conversation…', { exact: true })).toHaveCount(0, { timeout: 15000 });
  });
  test.afterEach(async ({ page }) => {
    const baseline = before.get(page);
    try {
      const reply = replies.get(page);
      if (reply && baseline) await expect.poll(() => demo.hasReply(reply, baseline.original), { timeout: 10000 }).toBe(true);
    } finally {
      await page.close();
      if (baseline) console.log('Removed demo navigation messages:', await demo.cleanup(baseline.original, baseline.started, allowed.get(page) ?? new Set()));
    }
  });

  for (const width of [360, 1280]) {
    test.describe(`${width}px`, () => {
      test.beforeEach(async ({ page }) => { await page.setViewportSize({ width, height: 900 }); });
      const send = async (page: Page, message: string) => {
        await page.getByRole('textbox', { name: 'Message Philip' }).fill(message);
        await page.getByRole('button', { name: 'Send message', exact: true }).click();
      };

      test('opens a public page with correct browser Back behavior', async ({ page }) => {
        await send(page, 'open the buyers guide');
        await expect(page).toHaveURL(/\/buyers-guide$/);
        await expect(page.locator('main').getByRole('heading', { level: 1 })).toContainText(/guide|buy/i);
        await page.goBack();
        await expect(page).toHaveURL(/\/client\/properties$/);
        await expect(page.locator('main').getByRole('heading', { level: 1 })).toBeVisible();
      });

      test('opens the photo control inside Philip without routing elsewhere', async ({ page }) => {
        await send(page, 'open image search');
        await expect(page.getByRole('button', { name: 'Upload an image to find similar properties' })).toBeFocused();
        await expect(page).toHaveURL(/\/client\/properties$/);
      });

      test('opens My Documents rather than a similarly named page', async ({ page }) => {
        await send(page, 'open my documents');
        await expect(page).toHaveURL(/\/client\/documents$/);
        await expect(page.locator('main').getByRole('heading', { level: 1 })).toContainText(/My Documents/i);
      });

      test('answers where a feature is without navigating or performing it', async ({ page }) => {
        await send(page, 'Where is the loan calculator?');
        await expect(page.getByRole('log', { name: 'Conversation with Philip' }).getByText(/Open an available property from Browse Properties/)).toBeVisible();
        await expect(page).toHaveURL(/\/client\/properties$/);
      });

      test('opens the real notification bell without changing pages', async ({ page }) => {
        await send(page, 'open my notifications');
        await expect(page.locator('[data-slot="popover-content"]').getByText('Notifications', { exact: true })).toBeVisible();
        await expect(page).toHaveURL(/\/client\/properties$/);
      });
    });
  }
});
