import { test, expect } from '@playwright/test';
import { waitForAppReady } from './helpers/session';

/**
 * The public Site Plan view — the flat, map-free lot plan on `/properties`.
 *
 * **It is no longer a tab. It is what Map View falls back to when Google Maps cannot load**, and
 * this spec reaches it by blocking the Maps JS at the network layer rather than by clicking a
 * control. That is deliberate and it is worth more than the tab test it replaced: the fallback
 * exists precisely because the georeferenced plan depends on authorization, map configuration and network tiles
 * — so "does the flat plan actually
 * appear when Maps dies?" is the one question that justifies keeping the component at all, and
 * before this nothing asked it.
 *
 * **Blocking the request is the only honest way to test this.** Unsetting the API key would take a
 * different branch (the `!GOOGLE_MAPS_API_KEY` early return) and needs a server restart; letting the
 * key be merely wrong depends on Google's response and is not deterministic.
 *
 * **Read-only, like every spec here**: it browses a public page, clicks a parcel to open its
 * detail panel, and writes nothing. `lots/` is `allow read: if true` precisely so a prospective
 * buyer can see which parcels are free before signing up, so this needs no sign-in at all.
 *
 * **What it is actually guarding**, because a view test that only asserts "the page rendered" is
 * worth nothing:
 *
 * 1. **Status comes from Firestore, never from the artwork.** The supplied plan bakes availability
 *    in as a yellow fill, so `extract-lot-shapes.js` repaints those white and everything coloured
 *    is live data. If the overlay ever stops rendering, the page still *looks* like a site plan —
 *    a stale drawing with no lot data on it. Asserting the interactive parcels exist is what
 *    separates those two.
 * 2. **Colour is never the only signal.** Every parcel carries an `aria-label` spelling its status
 *    out in words, and the legend pairs every swatch with its word. The palette otherwise asks the
 *    reader to tell red from green, which is exactly the deficiency it has to survive.
 * 3. **The thesis forbids online payments.** Enquiry is the action; a reserve/pay control appearing
 *    on a lot panel would be a scope violation, not a feature, so it is asserted absent.
 *
 * Deliberately NOT asserted: the number of lots, any specific block/lot number, or any particular
 * status. Those are live production data that PMDI changes, and pinning them here would turn a
 * sale into a red build.
 */

const LOT_LABEL = /square metres/;

/** Every host the Maps JS API bootstraps from. Aborting these is what makes `loadError` fire. */
const MAPS_JS = 'https://maps.googleapis.com/**';

test.describe('Public site plan (Map View fallback)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(MAPS_JS, (route) => route.abort());
    await page.goto('/properties');
    await waitForAppReady(page);
    // The launcher is client-only after auth resolution: its presence avoids an SSR-only click.
    await expect(page.getByRole('button', { name: 'Open Philip, the AI chat assistant' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Map View' }).click();
    // Confirm the requested view mounted before typing into the asynchronous catalogue.
    await expect(page.getByRole('status')).toContainText(/interactive map is unavailable/i);
  });

  test('tells the reader why they are seeing the plan instead of the map', async ({ page }) => {
    // Silently swapping one view for another would read as the map being broken. The notice is
    // the difference between a fallback and a bug, so it is asserted, not assumed.
    await expect(page.getByRole('status')).toContainText(/interactive map is unavailable/i);
  });

  test('the Site Plan tab is gone — one control, not two', async ({ page }) => {
    // Step 7 of the site-plan spec: merge-and-remove. If this ever passes again as a tab, the
    // two-controls-for-one-question problem is back.
    await expect(page.getByRole('button', { name: 'Site Plan' })).toHaveCount(0);
  });

  test('draws the plan with live lot data over it', async ({ page }) => {
    await expect(
      page.getByRole('img', { name: /subdivision plan of malolos heights/i })
    ).toBeVisible();

    // The overlay is a separate representation of the same data, so its presence is the thing
    // that proves lot status is being read at all.
    await expect(page.getByRole('group', { name: 'Estate lots' })).toBeVisible();

    const lots = page.getByRole('button', { name: LOT_LABEL });
    await expect(lots.first()).toBeAttached({ timeout: 20_000 });
    expect(await lots.count()).toBeGreaterThan(0);
  });

  test('spells every parcel status out in words, not colour alone', async ({ page }) => {
    const lots = page.getByRole('button', { name: LOT_LABEL });
    await expect(lots.first()).toBeAttached({ timeout: 20_000 });

    const labels = await lots.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('aria-label') ?? '')
    );
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      expect(label).toMatch(/(Available|Reserved|Sold|Not available)$/);
    }

    // "Not available" appears nowhere else on this page, so it is a safe handle on the legend —
    // the half of the same invariant a sighted reader relies on.
    await expect(page.getByText('Not available', { exact: true })).toBeVisible();
  });

  test('a parcel opens a detail panel whose total is marked INDICATIVE', async ({ page }) => {
    // Quotes belong to available parcels. The first live parcel may legitimately be sold.
    const lots = page.getByRole('button', { name: /square metres, Available$/ });
    await expect(lots.first()).toBeAttached({ timeout: 20_000 });
    await lots.first().click();

    await expect(page.getByText('Lot area', { exact: true })).toBeVisible();
    await expect(page.getByText('Rate', { exact: true })).toBeVisible();

    // Not cosmetic wording: Philip may never fabricate a price and neither may this panel. The
    // figure is area x rate; a real one comes from the accountant via `quotations/`.
    await expect(page.getByText('Indicative total', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Close lot details' }).click();
    await expect(page.getByText('Indicative total', { exact: true })).toHaveCount(0);
  });

  test('offers no way to reserve or pay for a lot', async ({ page }) => {
    const lots = page.getByRole('button', { name: LOT_LABEL });
    await expect(lots.first()).toBeAttached({ timeout: 20_000 });
    await lots.first().click();
    await expect(page.getByRole('button', { name: 'Close lot details', exact: true })).toBeVisible();
    const status = (await lots.first().getAttribute('aria-label'))!;
    if (status.endsWith(', Available')) {
      await expect(page.getByText('Indicative total', { exact: true })).toBeVisible();
    } else {
      await expect(page.getByText('Indicative total', { exact: true })).toHaveCount(0);
    }

    // Anchored: a parcel's own button names its status ("…, Reserved"), which is not an action.
    await expect(
      page.getByRole('button', { name: /^(reserve|pay|buy now|checkout|add to cart)/i })
    ).toHaveCount(0);
  });

  test('still shows the parcels when the filter matches no house design', async ({ page }) => {
    // **The invariant that moved with the view rather than going away.** Estate land is not the
    // house-design list, so a filter matching zero designs must not blank the parcels. It used to
    // hold because the Site Plan tab rendered outside the "no properties found" gate; it now holds
    // because Map View does. Same rule, different owner — and easy to lose in exactly that handover,
    // which is why it is pinned here.
    await page.getByPlaceholder(/Search/i).fill('zzzznomatchzzzz');
    await expect(page.getByText(/Showing 0 of \d+ properties/)).toBeVisible();

    await expect(page.getByText('No properties found')).toHaveCount(0);
    const lots = page.getByRole('button', { name: LOT_LABEL });
    await expect(lots.first()).toBeAttached({ timeout: 20_000 });
    expect(await lots.count()).toBeGreaterThan(0);
  });
});
