import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LOT_PLAN_ESTATE_CROP } from '@/lib/lotPlanGeoref';

/**
 * Pins `scripts/build-plan-overlay.js`'s crop rectangle against `lotPlanGeoref.ts`'s.
 *
 * There is no build-time link between them and there cannot easily be one: the script is plain
 * CommonJS run by `node`, the constant is a TypeScript module bundled for the browser. The same
 * arrangement `uploadLimits.ts` has with `storage.rules`, and for the same reason — so this test
 * parses the script as **text** rather than importing it, which would drag `sharp` into the unit
 * suite.
 *
 * **Why it matters more than it looks.** If the two drift, the overlay image is cut from one
 * rectangle and placed on the map using another's bounds. Nothing errors; the estate simply renders
 * shifted and stretched, which is indistinguishable at a glance from the eye-alignment being
 * slightly off — and would send someone tuning the georeference to fix a bug that is actually in
 * the crop.
 */

const scriptSource = readFileSync(
  join(process.cwd(), 'scripts', 'build-plan-overlay.js'),
  'utf8'
);

const readCropField = (field: 'x0' | 'y0' | 'x1' | 'y1'): number => {
  const block = scriptSource.match(/const ESTATE_CROP = \{([^}]*)\}/);
  expect(block, 'ESTATE_CROP not found in build-plan-overlay.js').toBeTruthy();
  const match = block![1].match(new RegExp(`${field}:\\s*([0-9.]+)`));
  expect(match, `${field} not found in ESTATE_CROP`).toBeTruthy();
  return Number(match![1]);
};

describe('plan overlay crop', () => {
  it('matches LOT_PLAN_ESTATE_CROP in lotPlanGeoref.ts exactly', () => {
    expect(readCropField('x0')).toBe(LOT_PLAN_ESTATE_CROP.x0);
    expect(readCropField('y0')).toBe(LOT_PLAN_ESTATE_CROP.y0);
    expect(readCropField('x1')).toBe(LOT_PLAN_ESTATE_CROP.x1);
    expect(readCropField('y1')).toBe(LOT_PLAN_ESTATE_CROP.y1);
  });

  it('is a well-formed rectangle inside the sheet', () => {
    const { x0, y0, x1, y1 } = LOT_PLAN_ESTATE_CROP;
    expect(x0).toBeGreaterThanOrEqual(0);
    expect(y0).toBeGreaterThanOrEqual(0);
    expect(x1).toBeLessThanOrEqual(1);
    expect(y1).toBeLessThanOrEqual(1);
    expect(x1).toBeGreaterThan(x0);
    expect(y1).toBeGreaterThan(y0);
  });

  it('still clears the drawing furniture that falls inside the crop', () => {
    // The legend, compass and title block all sit inside the estate's bounding box, so cropping
    // alone leaves them on the map. Losing these rectangles is a silent regression: the image
    // still renders, with a compass rose floating over a neighbouring barangay.
    expect(scriptSource).toMatch(/LOT PRICE/);
    expect(scriptSource).toMatch(/legend \+ compass \+ title block/);
  });

  it('inverts the line work, because black on satellite is invisible', () => {
    // Verified in a real browser before this was added: with black line work only the saturated
    // green park and clubhouse fills showed at all against the satellite base map.
    expect(scriptSource).toMatch(/INK_THRESHOLD/);
  });
});
