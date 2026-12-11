/**
 * Where the Malolos Heights subdivision plan sits on the Earth.
 *
 * **This is the single source of truth for the georeferenced Site Plan overlay, and it is data on
 * purpose.** Bench chose "align by eye against satellite now, refine later", so re-aligning must be
 * an edit to [LOT_PLAN_ALIGNMENT_OFFSET_M] — two numbers, in metres — never a rebuild. The bounds
 * themselves are **computed** from the anchor, the offset, the scale and the sheet size, so they
 * cannot drift away from their own derivation. Design rationale:
 * the "georeferenced site plan" design note (2026-09-13).
 *
 * **There is NO Android counterpart yet** — `util/LotPlanGeoref.kt` does not exist (checked
 * 2026-09-13; the mobile repo has `util/MapDefaults.kt` and nothing matching `LOT_PLAN`). An
 * earlier version of this comment claimed the mirror already existed, which was aspirational.
 * When the Android half of the site plan is built it must copy these numbers, in the
 * `MapDefaults.kt`/`googleMapsLoader.ts` and `PasswordPolicy.kt`/`passwordPolicy.ts` arrangement —
 * no build-time link, the tests on each side are the link — or the two platforms will draw the
 * estate in different places. Android's ground overlay also takes a `bearing`; leave it at 0,
 * because the rotation here is measured at ~0.1°.
 *
 * ---
 *
 * ## How these numbers were derived, so a future session can redo it rather than trust it
 *
 * **Everything below was re-derived on 2026-09-13 against GROUND CONTROL, after two earlier
 * attempts to fix the alignment by nudging the offset failed and Bench rejected the result twice.**
 * They failed because the error was never the offset: the plan was ~187 m away, sitting on the
 * *neighbouring* subdivision, and a 38 m / 48 m nudge cannot cross that.
 *
 * **The control is OpenStreetMap, not the imagery.** OSM carries the estate as a named polygon
 * (`way/1091242665`, `landuse=residential`, `name="Malolos Heights Estate"`, `residential=gated`)
 * plus separately-mapped street centrelines inside it. Two independent fits were run:
 *   1. shape overlap between the plan's filled estate outline and that polygon — IoU **0.90**;
 *   2. the plan's own road network against the OSM street vertices inside the estate.
 * They agree to **~7 m and ~1.5 % in scale**, and the road fit is the one adopted, because the
 * streets are mapped by different contributors than the polygon and are what a buyer actually sees.
 *
 * **Do NOT try to register the plan against satellite imagery by correlation.** It was tried and it
 * is actively misleading here: correlation matches dense line work to dense rooftops, and the
 * estate is *largely unbuilt* — which is the entire premise of the product, PMDI is still selling
 * lots in it. The fully built subdivision immediately north-west scores far better and is wrong.
 * That is precisely the trap the earlier alignment fell into.
 *
 * **Scale — 6.4686 px per metre**, from the road fit. The previous value, 6.1725, came from the
 * median `pxPerSqm` over 16 hand-read area labels in `scripts/data/lots.json`; that is a proxy
 * control and it was **4.8 % small in linear terms** (≈10 % in area). The label-derived number is
 * still worth keeping as a sanity bound — the two must stay within ~10 % of each other or one of
 * them is badly wrong — but it is no longer the derivation.
 *
 * **The crop rectangle is measured, not eyeballed.** The first pass read it off a gridded render by
 * eye and got the vertical extent wrong at both ends — which put the overlay visibly low on the
 * map. It is now the ink bounding box of the plan with the drawing furniture masked out.
 *
 * **Rotation — zero, and now MEASURED rather than merely inspected.** The compass rose has N
 * straight up, which was checked by looking at it; that only ever established the drawing's claim
 * about itself. Solving for rotation as a free parameter returns **+0.07°** from the shape fit and
 * **+0.12°** from the road fit — zero to within the control's precision. So the plat really is
 * north-up, and the "maybe the plat was drawn to grid north" hypothesis is **disproved, not
 * untested**.
 *
 * This is load-bearing for parity, which is why it was worth measuring rather than assuming:
 * **web's `google.maps.GroundOverlay` takes `LatLngBounds` and cannot rotate at all**, while
 * Android's takes a `bearing`. A rotated plan would have been renderable on one platform and not
 * the other. Measured at ~0.1°, so bounds-only overlays remain viable on both and nothing further
 * is needed. If some future re-survey ever does show a real rotation, pre-rotate the PNG in
 * `scripts/build-plan-overlay.js` and keep bounds-only overlays on both — do not reach for a custom
 * `OverlayView` on web.
 *
 * **Anchor — the estate's centre on the ground.** Note this anchors the **estate**, not the sheet:
 * the drawing sits off-centre because the title block, compass and legend occupy the lower right,
 * so the estate's centre in image space is (0.51875, 0.4687) rather than (0.5, 0.5) — the midpoint
 * of [LOT_PLAN_ESTATE_CROP]. Anchoring the sheet centre instead would shift everything by ~20 m.
 *
 * ## The anchor changed on 2026-09-13, and which constant was wrong got INVERTED
 *
 * This file used to anchor on `14.836849414951756, 120.85813894232143`, the estate centre Bench
 * supplied, and it recorded as an open worry that his point was "**~173 m** from
 * `MALOLOS_HEIGHTS_CENTER`" — concluding that **that constant** was the suspect one and "the next
 * thing to re-check on both platforms".
 *
 * **It was the other way round.** Fitting the plan to ground control puts its anchor at
 * `14.8356794, 120.8591858`, which is **4.4 m** from `MALOLOS_HEIGHTS_CENTER`
 * (`14.8357025, 120.8592187`) and ~172 m from the supplied point. So `MALOLOS_HEIGHTS_CENTER` is
 * right — unsurprising in hindsight, since it came from Nominatim, i.e. ultimately from the same
 * OSM polygon this fit uses — and the supplied coordinate lands in the built subdivision
 * north-west of the estate, not in it.
 *
 * **This matters beyond this file: "re-centre `MALOLOS_HEIGHTS_CENTER` on both platforms" was
 * queued as work, and doing it would have moved every Philview map, web and Android, off the
 * estate.** That item is cancelled, not deferred.
 *
 * [LOT_PLAN_ANCHOR] is therefore set to `MALOLOS_HEIGHTS_CENTER`'s value so the repo's two
 * statements of "where the estate is" cannot disagree, and the residual few metres the fit actually
 * measured are carried visibly in [LOT_PLAN_ALIGNMENT_OFFSET_M] rather than absorbed.
 */

export type LotPlanBounds = {
  north: number;
  south: number;
  east: number;
  west: number;
};

/** A normalised sub-rectangle of the plan image, 0..1, y growing downward. */
export type LotPlanRect = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

/**
 * The estate centre, and the point [LOT_PLAN_BOUNDS] is built around.
 *
 * Deliberately the same pair as `MALOLOS_HEIGHTS_CENTER` in `googleMapsLoader.ts` — see the header.
 * `src/__tests__/lotPlanGeoref.test.ts` pins them together, because two constants in one repo both
 * claiming to be "the estate centre" and quietly differing is what produced the 187 m error this
 * replaced. They are duplicated rather than imported so this module stays free of
 * `@react-google-maps/api`, which `googleMapsLoader.ts` pulls in at module scope and which would
 * drag React into a pure unit-tested module.
 */
export const LOT_PLAN_ANCHOR = {
  lat: 14.8357025,
  lng: 120.8592187,
} as const;

/** Where that anchor falls in the plan image. NOT (0.5, 0.5) — see the header. */
export const LOT_PLAN_ANCHOR_POINT = { x: 0.51875, y: 0.4687 } as const;

/**
 * The residual correction from the ground-control fit, in metres, applied to [LOT_PLAN_ANCHOR].
 *
 * **This is now small — a few metres — and that is the point.** It previously read
 * `{ east: 38, north: 48 }`, which was an attempt to nudge a plan that was actually ~187 m away
 * onto the right place, and it could never have worked. With the anchor corrected, what is left is
 * the genuine residual between the road fit and `MALOLOS_HEIGHTS_CENTER`, which is inside the
 * precision of the control itself. It is kept rather than rounded to zero because it is what was
 * measured, and because zeroing it would assert an agreement the control cannot support either.
 *
 * Re-aligning is still an edit to these two numbers — but if a future correction ever needs to be
 * large again, that is a signal the *anchor* is wrong, not the offset. Do not grow this to absorb
 * a hundred metres; that is the exact mistake this replaced.
 */
export const LOT_PLAN_ALIGNMENT_OFFSET_M = { east: -3.5, north: -2.6 } as const;

/**
 * Linear scale of the rendered sheet, from the ground-control road fit (see the header).
 *
 * The extractor's own `pxPerSqm` control over 16 hand-read area labels gives 6.1725, which is
 * 4.8 % smaller; the test keeps the two within 10 % of each other as a sanity bound, but the
 * label-derived figure is a proxy and this one is measured against the ground.
 */
export const LOT_PLAN_SCALE_PX_PER_M = 6.4686;

/** The rendered sheet, matching `lots.json`'s `planWidth`/`planHeight` at `renderScale: 3`. */
export const LOT_PLAN_SIZE_PX = { width: 3573, height: 2526 } as const;

/**
 * The estate's own extent within the sheet, read off a gridded render.
 *
 * Everything outside this is drawing furniture — title block, compass, legend, margins, and a
 * "LOT 4528" note below the boundary — which must not be laid on the map, or the title block ends
 * up floating over a neighbouring barangay.
 */
export const LOT_PLAN_ESTATE_CROP: LotPlanRect = {
  x0: 0.1676,
  y0: 0.0079,
  x1: 0.8699,
  y1: 0.9295,
};

/** Metres per degree of latitude. Spherical-Earth constant; good to ~0.1% at this latitude. */
export const METRES_PER_DEGREE_LAT = 111320;

/** Metres per degree of longitude at a given latitude. */
export function metresPerDegreeLng(lat: number): number {
  return METRES_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
}

/**
 * The whole sheet's footprint on the ground — **computed, never typed**.
 *
 * Lot shapes are normalised against the **sheet**, so this (not the cropped view) is what
 * `toLatLng()` projects against.
 *
 * Deriving it in code rather than hardcoding four numbers removes a whole class of error: there is
 * no way for the bounds to disagree with the anchor, the offset, the scale or the sheet size,
 * because they no longer exist independently of them. Re-aligning means editing
 * [LOT_PLAN_ALIGNMENT_OFFSET_M] — one place, two numbers, in metres, which is a unit a person can
 * reason about. Hand-edited bounds would drift from their own stated derivation the first time
 * anyone nudged them.
 */
function deriveSheetBounds(): LotPlanBounds {
  const mLng = metresPerDegreeLng(LOT_PLAN_ANCHOR.lat);
  const lat = LOT_PLAN_ANCHOR.lat + LOT_PLAN_ALIGNMENT_OFFSET_M.north / METRES_PER_DEGREE_LAT;
  const lng = LOT_PLAN_ANCHOR.lng + LOT_PLAN_ALIGNMENT_OFFSET_M.east / mLng;

  const widthM = LOT_PLAN_SIZE_PX.width / LOT_PLAN_SCALE_PX_PER_M;
  const heightM = LOT_PLAN_SIZE_PX.height / LOT_PLAN_SCALE_PX_PER_M;

  const west = lng - LOT_PLAN_ANCHOR_POINT.x * (widthM / mLng);
  const north = lat + LOT_PLAN_ANCHOR_POINT.y * (heightM / METRES_PER_DEGREE_LAT);
  return {
    north,
    south: north - heightM / METRES_PER_DEGREE_LAT,
    west,
    east: west + widthM / mLng,
  };
}

export const LOT_PLAN_BOUNDS: LotPlanBounds = deriveSheetBounds();

/**
 * The ground footprint of a normalised sub-rectangle of the sheet.
 *
 * Used to place the **cropped** estate image, whose bounds are a derived view of the sheet's rather
 * than a second set of hand-tuned numbers. One georeference, one place to correct.
 */
export function cropBounds(bounds: LotPlanBounds, rect: LotPlanRect): LotPlanBounds {
  const latSpan = bounds.north - bounds.south;
  const lngSpan = bounds.east - bounds.west;
  return {
    // y grows DOWNWARD in image space and latitude grows NORTHWARD, so y0 is the north edge.
    north: bounds.north - rect.y0 * latSpan,
    south: bounds.north - rect.y1 * latSpan,
    west: bounds.west + rect.x0 * lngSpan,
    east: bounds.west + rect.x1 * lngSpan,
  };
}

/** The bounds the estate overlay image is drawn at. */
export const LOT_PLAN_ESTATE_BOUNDS: LotPlanBounds = cropBounds(
  LOT_PLAN_BOUNDS,
  LOT_PLAN_ESTATE_CROP
);
