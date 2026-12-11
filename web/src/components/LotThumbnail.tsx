'use client';
import * as React from 'react';
import { boundingBox, pointsToSvg } from '@/lib/lotGeometry';
import type { Lot } from '@/lib/lots';
import { LOT_STATUS_STYLE } from './LotMapView';

const PLAN_SRC = '/lot-plan.png';

/**
 * A lot's "photograph": a crop of the subdivision plan centred on that parcel, with the parcel
 * itself picked out.
 *
 * ## Why this and not a picture
 *
 * A lot has no house on it, so there is nothing to photograph — and a stock image of grass would
 * be the data slop the survey direction exists to remove. What a buyer actually wants to know
 * about a bare parcel is **where it sits**, so the thumbnail answers that literally: it is the same
 * drawing, the same geometry and the same colours they will meet on the site plan, just zoomed to
 * one parcel. Recognising it on the map afterwards is then a memory task, not a search.
 *
 * ## The crop is square in PLAN space, and that is the whole trick
 *
 * `LotMapView` draws the plan into a `0 0 100 100` viewBox with `preserveAspectRatio="none"`, so
 * the drawing is already stretched into a square and `pointsToSvg()` emits coordinates in that
 * same stretched space. This reuses **both** conventions unchanged: the `<image>` is laid down at
 * `0,0,100,100` and the viewBox is narrowed to the lot's bounding box. Because nothing is
 * re-projected, a polygon lands on exactly the ink it lands on in the full view — which is what
 * makes "this is where you will see it" a true statement rather than an approximation.
 *
 * Taking the **larger** of width and height for the crop keeps it square, so a long thin parcel is
 * not stretched into a different shape than the map shows it in.
 *
 * ## No second palette
 *
 * Fill and stroke come from `LotMapView`'s own `LOT_STATUS_STYLE`, imported rather than copied.
 * Four property-status palettes is the defect Q54 spent a session removing; a fifth, for lots,
 * would be the same mistake with a different noun.
 */
export function LotThumbnail({
  lot,
  className,
  padding = 0.045,
}: {
  lot: Lot;
  className?: string;
  /** Plan-space margin around the parcel, in 0..1 units. Enough context to place it, not so much
   *  that the parcel becomes a speck. */
  padding?: number;
}) {
  const [imageFailed, setImageFailed] = React.useState(false);

  const view = React.useMemo(() => {
    const bb = boundingBox(lot.shape);
    const w = bb.maxX - bb.minX;
    const h = bb.maxY - bb.minY;
    if (!Number.isFinite(w) || !Number.isFinite(h) || (w === 0 && h === 0)) return null;

    // Square crop so the parcel keeps the shape the map draws it in.
    const size = Math.min(1, Math.max(w, h) + padding * 2);
    const cx = (bb.minX + bb.maxX) / 2;
    const cy = (bb.minY + bb.maxY) / 2;
    // Clamp so a parcel near the sheet edge does not pull the crop off the drawing, which would
    // show a band of empty page instead of the neighbourhood.
    const x = Math.min(Math.max(cx - size / 2, 0), 1 - size);
    const y = Math.min(Math.max(cy - size / 2, 0), 1 - size);
    return `${+(x * 100).toFixed(3)} ${+(y * 100).toFixed(3)} ${+(size * 100).toFixed(3)} ${+(
      size * 100
    ).toFixed(3)}`;
  }, [lot.shape, padding]);

  const points = pointsToSvg(lot.shape);
  const style = LOT_STATUS_STYLE[lot.status];

  if (!view || !points || imageFailed) {
    // The plan is one committed PNG, so this is a deploy fault rather than a per-lot one — say so
    // instead of drawing an empty frame that reads as "this parcel has no location".
    return (
      <div
        className={`flex items-center justify-center bg-muted p-3 text-center text-xs text-muted-foreground ${className ?? ''}`}
      >
        Site plan image unavailable
      </div>
    );
  }

  return (
    <svg
      viewBox={view}
      preserveAspectRatio="none"
      className={className}
      role="img"
      aria-label={`Position of this lot on the Malolos Heights Estate site plan`}
    >
      <image
        href={PLAN_SRC}
        x="0"
        y="0"
        width="100"
        height="100"
        preserveAspectRatio="none"
        onError={() => setImageFailed(true)}
      />
      {/* Everything outside the parcel is dimmed rather than cropped away: the neighbours are the
          context that makes the parcel findable, but they must not compete with it. */}
      <rect x="0" y="0" width="100" height="100" fill="rgba(11,22,43,0.35)" />
      <polygon points={points} fill={style.fill} stroke={style.stroke} strokeWidth={0.35} />
    </svg>
  );
}
