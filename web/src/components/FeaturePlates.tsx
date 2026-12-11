'use client';

import * as React from 'react';
import { STATUS_LEGEND } from '@/lib/statusColors';

/**
 * One small drawing per platform feature, for the logged-out site.
 *
 * **Why these are drawings and not icons.** The landing section used to state eight capabilities as
 * eight paragraphs of prose with a 40 px Lucide glyph beside each -- an essay with decoration. A
 * glyph tells you the *category* (a box, a camera); it cannot tell you the *claim*. These plates
 * each draw the one thing the feature actually asserts:
 *
 * - `ar` draws a **dimension line**, because "at true scale" is a claim about measurement and a
 *   dimension line is how a drawing makes that claim.
 * - `philip` draws an arrow out of the conversation and into a **solid staff box**, because the
 *   scope constraint is that the assistant escalates and never decides.
 * - `portal` draws a **right-aligned mono column under a rule**, because "itemised" means a ledger.
 * - `oversight` draws **two signature boxes**, because maker-checker is literally two hands.
 *
 * ## Rules these follow, and why breaking one is visible
 *
 * **Everything is stroked in `currentColor` at a single weight.** The plates inherit the text colour
 * of the cell they sit in, so they are correct in both themes with no dark-mode variant and no
 * hardcoded hex -- the defect class `DEVELOPER_GUIDE.md` warns about on every public page.
 *
 * **There is NO gold in these plates, and that is the considered position rather than an omission.**
 * A first pass gave each plate a small `--annotation` tick. Eight gold dashes across one section,
 * placed differently in every plate, stopped reading as annotation and started reading as a motif --
 * which is the exact failure the "gold is a mark, never a fill" rule exists to prevent. The section
 * already spends gold twice, on its eyebrow and its rule, and those two are what the colour means
 * here. **Adding a gold tick back to a plate dilutes both of them.**
 *
 * **The only colour beyond ink is status, and it is imported rather than chosen.**
 * `site-plan` reads `STATUS_LEGEND` from `statusColors.ts`, so the three parcels here are the same
 * green/amber/red as the real map, the real legend and Android's `SitePlanView.kt`. Writing
 * `#16a34a` into this file by hand would be the four-palette defect Q54 removed, reintroduced on a
 * marketing page where nobody would think to look for it.
 *
 * Every plate is `aria-hidden`: each one sits beside a real heading and a real sentence that carry
 * the same meaning, so announcing the drawing would only repeat them.
 */

const VIEW_BOX = '0 0 132 76';

/** Shared stroke setup. `vectorEffect` keeps the weight honest when the plate is scaled up. */
const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  vectorEffect: 'non-scaling-stroke',
} as const;

const HAIRLINE = { ...STROKE, strokeWidth: 1, opacity: 0.55 } as const;

function Plate({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox={VIEW_BOX}
      className="h-[76px] w-full max-w-[132px] text-foreground"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/**
 * Furniture placed in a room, dimensioned.
 *
 * **The dimension line is the load-bearing element, so it gets the full width of the plate.** The
 * feature's claim is "at true scale"; a dimension line with witness lines running down from the
 * object it measures is precisely how a drawing asserts a measurement, and it is the one mark here
 * that a reader cannot mistake for decoration.
 */
function ArPlate() {
  return (
    <Plate>
      {/* room, in plan */}
      <rect x="4" y="6" width="90" height="46" {...STROKE} />
      {/* door swing -- the detail that makes it read as a floor plan rather than a box */}
      <path d="M4 38 h13" {...STROKE} />
      <path d="M17 38 a13 13 0 0 0 -13 -13" {...HAIRLINE} />
      {/* the placed piece, with its back cushion */}
      <rect x="40" y="16" width="44" height="26" {...STROKE} />
      <path d="M40 24 h44" {...HAIRLINE} />
      {/* witness lines dropping from the object being measured */}
      <path d="M40 44 v18M84 44 v18" {...HAIRLINE} />
      {/* the dimension line itself, with drafting ticks rather than arrowheads */}
      <path d="M40 58 h44" {...STROKE} />
      <path d="M36 62 l8 -8M80 62 l8 -8" {...STROKE} />
    </Plate>
  );
}

/** Two turns of conversation, then an arrow out to a person. */
function PhilipPlate() {
  return (
    <Plate>
      <rect x="4" y="6" width="62" height="18" {...STROKE} />
      <path d="M12 13 h40M12 18 h26" {...HAIRLINE} />
      <rect x="30" y="30" width="62" height="18" {...STROKE} />
      <path d="M38 37 h40M38 42 h30" {...HAIRLINE} />
      {/* escalation */}
      <path d="M61 48 v10 h40" {...STROKE} />
      <path d="M97 54 l5 4 l-5 4" {...STROKE} />
      <rect x="101" y="48" width="27" height="20" fill="currentColor" />
    </Plate>
  );
}

/**
 * A run of parcels off a road, three of them carrying the real status palette.
 *
 * **Drawn as irregular quadrilaterals rather than a row of equal squares**, because equal squares
 * in three brand-adjacent colours read as a palette swatch, not as land. Real subdivision lots are
 * not identical: they taper on a curve and the corner lots are wider. The shapes below are
 * hand-set to look surveyed rather than generated.
 */
function SitePlanPlate() {
  // x-offsets of the lot boundaries along the frontage, deliberately uneven.
  const edges = [4, 27, 47, 70, 92, 128];
  return (
    <Plate>
      {/* the road reserve the lots front onto */}
      <path d="M2 62 h128" {...STROKE} />
      <path d="M2 70 h128" {...HAIRLINE} />
      {edges.slice(0, -1).map((x0, i) => {
        const x1 = edges[i + 1];
        // The rear boundary sits slightly higher on the right: a plan on a gentle curve.
        const backL = 12 + i * 2;
        const backR = 12 + (i + 1) * 2;
        const status = STATUS_LEGEND[i - 1];
        const d = `M${x0} ${backL} L${x1} ${backR} L${x1} 62 L${x0} 62 Z`;
        return (
          <path
            key={x0}
            d={d}
            fill={status ? status.hue : 'none'}
            fillOpacity={status ? 0.9 : 0}
            stroke="currentColor"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </Plate>
  );
}

/** A photograph, ranked against the catalogue. */
function ImageSearchPlate() {
  const bars = [52, 38, 21];
  return (
    <Plate>
      <rect x="4" y="12" width="46" height="44" {...STROKE} />
      {/* the mountain-and-sun stand-in for a photograph, drawn not iconified */}
      <path d="M4 44 l14 -14 l10 10 l9 -9 l13 13" {...STROKE} />
      <circle cx="38" cy="24" r="4" {...HAIRLINE} />
      {bars.map((w, i) => (
        <g key={w}>
          <rect x="62" y={14 + i * 16} width={w} height="8" {...STROKE} />
          <path d={`M62 ${26 + i * 16} h66`} {...HAIRLINE} />
        </g>
      ))}
    </Plate>
  );
}

/**
 * A ledger: labels left, figures right-aligned to a common edge, a rule, then the balance.
 *
 * **The right edge is the whole point.** `DEVELOPER_GUIDE.md`'s design direction sets every data figure in
 * mono and right-aligned so columns line up the way they do on a plat; a ledger whose figures do
 * not share an edge is just three bars. Every figure below ends at x=126, and the total sits under
 * the one full-width rule.
 */
function PortalPlate() {
  // Varying figure widths, all ending at the same right edge.
  const figures = [30, 22, 34];
  return (
    <Plate>
      {figures.map((w, i) => {
        const y = 12 + i * 14;
        return (
          <g key={i}>
            {/* the line item */}
            <path d={`M4 ${y + 4} h34`} {...HAIRLINE} />
            <rect x={126 - w} y={y} width={w} height="8" {...STROKE} />
          </g>
        );
      })}
      {/* the total rule -- a ledger's one structural line, full width */}
      <path d="M4 60 h122" {...STROKE} />
      <path d="M4 68 h26" {...HAIRLINE} />
      <rect x="82" y="64" width="44" height="9" fill="currentColor" />
    </Plate>
  );
}

/** Pending to confirmed, as a track. */
function AppointmentsPlate() {
  return (
    <Plate>
      <path d="M14 30 h104" {...HAIRLINE} />
      <circle cx="14" cy="30" r="7" {...STROKE} />
      <circle cx="66" cy="30" r="7" {...STROKE} />
      <circle cx="118" cy="30" r="7" fill="currentColor" />
      <path d="M114 30 l3 3 l6 -7" fill="none" stroke="var(--card)" strokeWidth="1.5" />
      {/* the ticks under a track are how a drawing labels stations */}
      <path d="M14 42 v8M66 42 v8M118 42 v8" {...HAIRLINE} />
    </Plate>
  );
}

/** A request, and the written answer coming back. */
function DocumentsPlate() {
  return (
    <Plate>
      <path d="M8 6 h34 l12 12 v40 h-46 z" {...STROKE} />
      <path d="M42 6 v12 h12" {...STROKE} />
      <path d="M16 30 h28M16 38 h28M16 46 h18" {...HAIRLINE} />
      {/* the reply */}
      <path d="M62 24 h44" {...STROKE} />
      <path d="M102 20 l5 4 l-5 4" {...STROKE} />
      <rect x="62" y="36" width="64" height="22" {...STROKE} />
      <path d="M70 44 h40M70 50 h26" {...HAIRLINE} />
    </Plate>
  );
}

/** Maker and checker: two boxes, and only the second is signed. */
function OversightPlate() {
  return (
    <Plate>
      <rect x="4" y="12" width="58" height="44" {...STROKE} />
      <rect x="70" y="12" width="58" height="44" {...STROKE} />
      {/* signature rules */}
      <path d="M12 46 h42M78 46 h42" {...HAIRLINE} />
      {/* the submitted change: written, unsigned */}
      <path d="M14 24 h38M14 32 h24" {...HAIRLINE} />
      {/* the approval: a countersignature */}
      <path d="M80 40 c8 -14 14 6 22 -10 c4 -8 8 4 14 -2" {...STROKE} />
    </Plate>
  );
}

const PLATES: Record<string, () => React.JSX.Element> = {
  ar: ArPlate,
  philip: PhilipPlate,
  'site-plan': SitePlanPlate,
  'image-search': ImageSearchPlate,
  portal: PortalPlate,
  appointments: AppointmentsPlate,
  documents: DocumentsPlate,
  oversight: OversightPlate,
};

/**
 * The plate for a feature id.
 *
 * Returns `null` for an unknown id rather than a placeholder: a feature added to
 * `platformFeatures.ts` without a drawing should render as a clean text row, not as a box with a
 * question mark in it. The row layout is written to survive a missing plate.
 */
export function FeaturePlate({ featureId }: { featureId: string }) {
  const Drawing = PLATES[featureId];
  if (!Drawing) return null;
  return <Drawing />;
}

export function hasFeaturePlate(featureId: string) {
  return featureId in PLATES;
}
