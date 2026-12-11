import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  STATUS_HUES,
  PAYMENT_SCHEDULE_HUES,
  NOTICE_TONE_HUES,
  STATUS_EDGES,
  STATUS_LEGEND,
  propertyStatusHue,
} from '@/lib/statusColors';

/**
 * Q54: property pins and lot parcels draw on the SAME Google Map, so their status palettes have to
 * agree. There is no build-time link between `statusColors.ts` and `LotMapView.tsx`'s own
 * `LOT_STYLES` — this test is the link, the same arrangement `uploadLimits.ts` has with
 * `storage.rules`.
 *
 * It parses `LotMapView.tsx` as source text rather than importing it, because that module pulls in
 * React and the lot types; the rules suites parse `firestore.rules` for the same reason.
 */

const LOT_MAP = join(process.cwd(), 'src', 'components', 'LotMapView.tsx');
const lotSource = readFileSync(LOT_MAP, 'utf8');

/** Pull `fill: 'rgba(r,g,b,a)'` and `stroke: '#hex'` out of one LOT_STYLES entry. */
function lotStyle(key: string): { rgb: [number, number, number]; stroke: string } {
  const line = lotSource
    .split('\n')
    .find((l) => new RegExp(`^\\s*'?${key}'?:\\s*\\{`).test(l));
  if (!line) throw new Error(`No LOT_STYLES entry for "${key}" in LotMapView.tsx`);
  const rgba = line.match(/rgba\((\d+),\s*(\d+),\s*(\d+)/);
  const stroke = line.match(/stroke:\s*'(#[0-9a-fA-F]{6})'/);
  if (!rgba || !stroke) throw new Error(`Could not parse fill/stroke for "${key}"`);
  return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], stroke: stroke[1] };
}

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

describe('property status colours match the lot palette (Q54)', () => {
  const pairs: Array<[keyof typeof STATUS_HUES, string]> = [
    ['Available', 'available'],
    ['Reserved', 'reserved'],
    ['Sold', 'sold'],
  ];

  it.each(pairs)('%s hue is the full-opacity form of the lot fill', (propertyStatus, lotStatus) => {
    expect(hexToRgb(STATUS_HUES[propertyStatus])).toEqual(lotStyle(lotStatus).rgb);
  });

  it.each(pairs)('%s edge matches the lot stroke', (propertyStatus, lotStatus) => {
    expect(STATUS_EDGES[propertyStatus].toLowerCase()).toBe(
      lotStyle(lotStatus).stroke.toLowerCase()
    );
  });

  it('the parser can actually fail, rather than matching anything', () => {
    // Control. Without this, a regex that silently matched nothing would make every assertion above
    // pass vacuously -- the exact "failure wearing a success costume" shape this repo keeps hitting.
    expect(() => lotStyle('no-such-status')).toThrow();
  });

  it('retired brand colours are gone from the map legend', () => {
    // The three that made a buyer read two legends on one map.
    const mapView = readFileSync(
      join(process.cwd(), 'src', 'components', 'PropertyMapView.tsx'),
      'utf8'
    );
    const legendBlock = mapView.slice(mapView.indexOf('Map Legend'));
    for (const retired of ['#F4C542', '#D9D9D9']) {
      expect(legendBlock.includes(retired), `${retired} still in the legend`).toBe(false);
    }
  });
});

describe('propertyStatusHue', () => {
  it('maps each known status to its hue', () => {
    expect(propertyStatusHue('Available')).toBe(STATUS_HUES.Available);
    expect(propertyStatusHue('Reserved')).toBe(STATUS_HUES.Reserved);
    expect(propertyStatusHue('Sold')).toBe(STATUS_HUES.Sold);
  });

  it('falls back to Available for an unknown or missing status', () => {
    // Deliberately the OPPOSITE of the lot map, which fails to `not-available`. A lot is a real
    // parcel someone may have bought, so refusing to offer it is the safe failure; a property is a
    // catalogue entry, and hiding one over an unrecognised string removes a listing staff published.
    expect(propertyStatusHue('Pending')).toBe(STATUS_HUES.Available);
    expect(propertyStatusHue(undefined)).toBe(STATUS_HUES.Available);
  });

  it('legend lists every known status, most available first', () => {
    expect(STATUS_LEGEND.map((r) => r.status)).toEqual(['Available', 'Reserved', 'Sold']);
    expect(STATUS_LEGEND.length).toBe(Object.keys(STATUS_HUES).length);
  });
});

/**
 * The second half of Q54, added 2026-09-14.
 *
 * Q54 unified the two *map* surfaces and stopped. Measured afterwards, `statusColors.ts` had
 * exactly **one** consumer while web carried **four** conventions for one property's status —
 * including a shadcn `variant` switch returning the brand navy, three lines from the very import
 * that fixed the pins. A card's green and that same property's parcel on the map beside it were
 * different greens; its info-window badge was navy.
 *
 * These tests pin the thing that actually regresses: not the hexes (those are already pinned
 * above against the lot palette) but **that no component hand-rolls its own palette again**.
 */
describe('one property-status palette, not four', () => {
  const COMPONENTS = join(process.cwd(), 'src', 'components');

  /** Strip comments, so the prose explaining this change cannot fail the test it describes. */
  const stripComments = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');

  const read = (...parts: string[]) =>
    stripComments(readFileSync(join(COMPONENTS, ...parts), 'utf8'));

  it('control: the stripper really removes the hexes named in prose', () => {
    // Without this, a file that only MENTIONS `#3BAE4A` in a comment would fail, and a broken
    // stripper would be indistinguishable from a clean codebase. Twice on 2026-09-14 a new
    // scanner in this repo failed on documentation written by the fix it was guarding.
    expect(stripComments("/* was #3BAE4A */ const x = 1;")).not.toContain('#3BAE4A');
    expect(stripComments("// emerald-100 used to be here\nconst x = 1;")).not.toContain('emerald-100');
    expect(stripComments("const real = '#3BAE4A';")).toContain('#3BAE4A');
  });

  it('every status surface renders the shared PropertyStatus component', () => {
    // Q54's second half unified four COLOUR conventions; 2026-09-15 unified the SHAPE too, which
    // is the half that was still reading as generated. All three call sites now render the same
    // component rather than three containers sharing a class string.
    for (const file of ['PropertyCard.tsx', 'PropertyDetailPage.tsx', 'PropertyMapView.tsx']) {
      expect(read(file), `${file} should use PropertyStatus`).toContain('PropertyStatus');
    }
  });

  it('no surface has gone back to a hand-rolled palette', () => {
    expect(read('PropertyCard.tsx'), 'the old #3BAE4A green is back').not.toContain('#3BAE4A');
    expect(read('PropertyDetailPage.tsx'), 'the old emerald/amber palette is back')
      .not.toMatch(/emerald-\d00|amber-\d00/);
    expect(read('PropertyMapView.tsx'), 'getStatusBadgeVariant is back')
      .not.toContain('getStatusBadgeVariant');
  });

  it('the tinted-pill badge shape is gone everywhere, not just recoloured', () => {
    // THE POINT OF THIS ONE. The rejected shape was `bg-<hue>/10` + `border-<hue>/30` + darker
    // text -- the default shadcn Badge recipe, and a visible "generated app" tell wherever it
    // appears. Recolouring it would have kept the tell, so this fails on the SHAPE returning on
    // any status surface, in any hue, however correct the colour is.
    const TINTED_PILL = /(bg|border)-(green|yellow|red|emerald|amber)-\d00\/\d0/;
    // ClientDashboard added Q71: audit #19 found this list was four hardcoded files, and the one
    // surface the SAME suite pins for StatusMark was not among them -- so it could regress and pass.
    for (const file of ['PropertyCard.tsx', 'PropertyDetailPage.tsx', 'PropertyMapView.tsx', 'PropertyStatus.tsx', 'dashboards/ClientDashboard.tsx']) {
      expect(read(file), `${file} has gone back to a tinted pill`).not.toMatch(TINTED_PILL);
    }
  });

  /**
   * Q71: the regex above only ever saw the PALETTE-STEP spelling. The identical shape written in
   * design tokens -- `bg-chart-4/10` + `text-chart-4` + `border-chart-4/20` -- was structurally
   * invisible to it, and one was live on the customer's own dashboard while this suite stayed green.
   *
   * A single-class regex cannot catch it without crying wolf: `bg-primary/5` under a `border-primary/20`
   * is a legitimate staff-response callout, and `bg-primary/90` is a solid badge. What is unmistakable
   * is the RECIPE -- one token used as a low-opacity fill AND a low-opacity border AND the text colour
   * on the same element. That triple is the shadcn Badge default and nothing else.
   */
  const TOKENS = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'primary', 'secondary', 'destructive', 'annotation'];

  function tintedPillTokens(source: string): string[] {
    const hits: string[] = [];
    for (const m of source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
      const cls = m[1] ?? m[2] ?? '';
      for (const t of TOKENS) {
        // NOTE the doubled backslashes: inside a template literal `\b` is a BACKSPACE character,
        // not a word boundary, so the single-escaped version silently matched nothing.
        const fill = new RegExp(`bg-${t}\\/(5|10|15|20|25|30)\\b`).test(cls);
        const edge = new RegExp(`border-${t}\\/(10|15|20|25|30|40)\\b`).test(cls);
        const text = new RegExp(`text-${t}\\b`).test(cls);
        if (fill && edge && text) hits.push(`${t}: ${cls}`);
      }
    }
    return hits;
  }

  it('the tinted-pill RECIPE is gone in its token spelling too (Q71)', () => {
    for (const file of ['PropertyCard.tsx', 'PropertyDetailPage.tsx', 'PropertyMapView.tsx', 'PropertyStatus.tsx', 'dashboards/ClientDashboard.tsx']) {
      expect(tintedPillTokens(read(file)), `${file} has a token-spelled tinted pill`).toEqual([]);
    }
  });

  it('control: the token check catches the recipe and spares the look-alikes', () => {
    // The real defect, as it was actually written on ClientDashboard.
    expect(tintedPillTokens('<span className="bg-chart-4/10 text-chart-4 border-chart-4/20" />')).toHaveLength(1);
    // Look-alikes that must NOT trip it, both real code in this repo.
    expect(tintedPillTokens('<div className="rounded-control border border-primary/20 bg-primary/5 p-3" />')).toEqual([]);
    expect(tintedPillTokens('<div className="rounded-full bg-primary/90 px-2 text-white" />')).toEqual([]);
    // A solid token fill is a different shape entirely.
    expect(tintedPillTokens('<span className="bg-primary text-primary-foreground" />')).toEqual([]);
  });

  it('control: that pattern really does match the shape it is meant to catch', () => {
    // Without this the test above passes on a broken regex exactly as it does on a clean repo.
    const TINTED_PILL = /(bg|border)-(green|yellow|red|emerald|amber)-\d00\/\d0/;
    expect('bg-green-600/10 text-green-700 border-green-600/30').toMatch(TINTED_PILL);
    expect('bg-red-600/10').toMatch(TINTED_PILL);
    expect('bg-card border px-2 py-1').not.toMatch(TINTED_PILL);
  });

  it('the swatch reads its colour from STATUS_HUES rather than a second palette', () => {
    // The old classes restated the hues as literal palette steps because Tailwind's JIT cannot
    // see a runtime-built class; a `PALETTE_STEP` map and its test existed only to keep that
    // duplication honest. Resolving the hue removes the duplication instead of guarding it.
    const source = read('PropertyStatus.tsx');
    expect(source).toContain('propertyStatusHue');
    expect(source, 'PropertyStatus should not hard-code a hex').not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it('the shape lives in StatusMark, and both vocabularies go through it', () => {
    // Extracted 2026-09-15 so payment-schedule status could share the SHAPE without sharing
    // property hues. If a surface stops going through it, the tinted pill can come back on that
    // one surface alone -- which is exactly how four palettes happened the first time.
    expect(read('PropertyStatus.tsx')).toContain('StatusMark');
    expect(read('dashboards/ClientDashboard.tsx')).toContain('StatusMark');
  });

  it('the two vocabularies keep SEPARATE hue maps', () => {
    // Property and payment-schedule status are different domain objects; Android keeps
    // propertyStatusColor / appointmentStatusColor / quotationStatusColor apart for the same
    // reason. One shared map would be the four-palette bug inverted.
    expect(PAYMENT_SCHEDULE_HUES.active).not.toBe(STATUS_HUES.Available);
    expect(Object.keys(PAYMENT_SCHEDULE_HUES).sort()).toEqual(['active', 'overdue', 'paid']);
    // ...while the two readings that genuinely mean the same thing DO share a value, on purpose.
    expect(PAYMENT_SCHEDULE_HUES.overdue).toBe(STATUS_HUES.Sold);
    expect(PAYMENT_SCHEDULE_HUES.paid).toBe(STATUS_HUES.Available);
  });

  it('notice tones point AT the status hues rather than copying them', () => {
    // A banner's green and a parcel's green are the same semantic idea. An emerald/amber ramp
    // beside them was a second convention for a decision already made.
    expect(NOTICE_TONE_HUES.success).toBe(STATUS_HUES.Available);
    expect(NOTICE_TONE_HUES.warning).toBe(STATUS_HUES.Reserved);
    expect(NOTICE_TONE_HUES.error).toBe(STATUS_HUES.Sold);
  });

  it('status never depends on hue alone', () => {
    // The swatch is decorative -- the label always renders -- so the mark is redundant encoding
    // and is aria-hidden. A future "just the square, it is in the legend" change breaks this.
    const source = read('StatusMark.tsx');
    expect(source).toContain('aria-hidden');
    expect(source).toContain('{label}');
  });
});
