import type { Property } from './data/mockData';
import { TAKEN_LISTING_NOTICE, isListingRestricted } from '@/lib/listingAccess';
import { StatusMark } from '@/components/StatusMark';
import { propertyStatusHue } from '@/lib/statusColors';
import { formatPropertyPrice } from '@/lib/propertyPricing';

/**
 * The property **schedule** — the survey direction's replacement for the card grid.
 *
 * ## Why a schedule
 *
 * A subdivision plan does not present its parcels as a gallery; it lists them in a ruled schedule,
 * numbered, with every measured quantity in a column you can run your eye down. That is the whole
 * reason this direction chose a mono typeface: block, lot, area and price are numbers a buyer
 * compares against other numbers, and a card grid makes that comparison impossible — the figures
 * sit in different places on every card, at different lengths, unaligned.
 *
 * So every figure column here is `figure` (mono, tabular) and **right-aligned**, which is what
 * actually lines the digits up. `tabular-nums` forces one advance width per digit, so 1 and 8
 * occupy the same space and a column of prices aligns without any fixed-width hack.
 *
 * ## The grid did NOT go away, and that is deliberate
 *
 * The canvas says "property cards replaced by a numbered schedule", and on the strength of that
 * the schedule is the DEFAULT. But photography is how houses are sold, and deleting the only
 * surface that shows a property's image on a public marketing site is a product decision rather
 * than a styling one. Grid stays as a second view.
 *
 * **This is not the third-tab mistake that was corrected earlier.** The site plan was removed as a
 * separate tab because it answered the *same* question as Map ("which parcel?") with two controls.
 * Schedule and Grid answer different questions — *compare these seven* versus *show me this one* —
 * which is the ordinary list/grid pair every property site has, and Map is a third question again.
 *
 * ## Layout
 *
 * A real `<table>`, because this is tabular data and a screen reader should read it as one: column
 * headers associate with cells for free, which a grid of `<div>`s has to reconstruct by hand with
 * ARIA. The wrapper scrolls horizontally at narrow widths rather than reflowing — a schedule whose
 * columns wrap is no longer a schedule, and the page body itself must never scroll sideways.
 *
 * **Below `md` the rows stack instead** (2026-09-26 UI audit, S12): at 390 px the scrolling table
 * showed No, Design and half of Location, with Price and Status -- what a buyer compares -- off
 * screen behind a sideways scroll nobody discovers. Each row becomes a numbered entry whose figures
 * keep the mono, right-aligned column treatment, so it is still a schedule, read top to bottom.
 */
export function PropertySchedule({
  properties,
  onSelect,
  compareIds,
  onToggleCompare,
}: {
  properties: Property[];
  onSelect: (property: Property) => void;
  /** Respondent feedback 2026-10-27 (item 14): the rows ticked for a side-by-side compare. */
  compareIds?: readonly string[];
  onToggleCompare?: (property: Property) => void;
}) {
  const compareTick = (property: Property, layout: 'list' | 'table') =>
    onToggleCompare ? (
      // The 44 px label is the tap target (touch-targets.spec.ts); the box itself stays 16 px.
      <label
        htmlFor={`compare-${layout}-${property.id}`}
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center"
        onClick={(event) => event.stopPropagation()}
      >
        <input
          id={`compare-${layout}-${property.id}`}
          type="checkbox"
          className="h-4 w-4 accent-[var(--primary)]"
          aria-label={`Compare ${property.name}`}
          checked={compareIds?.includes(property.id) ?? false}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onChange={() => onToggleCompare(property)}
        />
      </label>
    ) : null;
  return (
    <>
    <ol className="divide-y border md:hidden" aria-label="Schedule of house designs">
      {properties.map((property, index) => { const taken = isListingRestricted(property); return (
        <li key={property.id} className="flex items-stretch">
          {!taken && onToggleCompare ? <span className="flex items-center pl-2">{compareTick(property, 'list')}</span> : null}
          <button
            type="button"
            disabled={taken}
            onClick={() => onSelect(property)}
            className="flex min-w-0 flex-1 flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-3">
                <span className="figure text-xs text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
                <span className="truncate font-medium text-foreground">{property.name}</span>
              </span>
              {!taken && <span className="figure shrink-0 text-sm font-medium text-foreground">{formatPropertyPrice(property)}</span>}
            </span>
            <span className="text-sm text-muted-foreground">{taken ? TAKEN_LISTING_NOTICE : property.location}</span>
            <span className="flex items-center justify-between gap-3 text-sm">
              <span className="figure text-muted-foreground">
                {taken ? '' : `${property.bedrooms ?? '—'} bed · ${property.bathrooms ?? '—'} bath · ${property.floorArea ?? '—'} sqm`}
              </span>
              <StatusMark hue={propertyStatusHue(property.status)} label={property.status} />
            </span>
          </button>
        </li>
      ); })}
    </ol>
    <div className="hidden overflow-x-auto border md:block">
      <table className="w-full min-w-[820px] border-collapse text-left">
        <caption className="sr-only">
          Schedule of house designs, with area, price and availability
        </caption>
        <thead>
          <tr className="bg-accent">
            {[
              { label: 'No', align: 'left' },
              { label: 'Design', align: 'left' },
              { label: 'Location', align: 'left' },
              { label: 'Bed', align: 'right' },
              { label: 'Bath', align: 'right' },
              { label: 'Floor sqm', align: 'right' },
              { label: 'Price', align: 'right' },
              { label: 'Status', align: 'left' },
              ...(onToggleCompare ? [{ label: 'Compare', align: 'left' }] : []),
            ].map((col) => (
              <th
                key={col.label}
                scope="col"
                className={`figure border-b px-3 py-2.5 text-[10px] uppercase tracking-[0.08em] font-normal text-muted-foreground ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {properties.map((property, index) => { const taken = isListingRestricted(property); return (
            <tr
              key={property.id}
              onClick={taken ? undefined : () => onSelect(property)}
              tabIndex={taken ? undefined : 0}
              role={taken ? undefined : 'link'}
              aria-label={taken ? `${property.name}, ${property.status}` : `${property.name}, ${formatPropertyPrice(property)}, ${property.status}`}
              onKeyDown={(event) => {
                if (!taken && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  onSelect(property);
                }
              }}
              className={taken ? 'border-b last:border-b-0' : 'cursor-pointer border-b transition-colors last:border-b-0 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none'}
            >
              {/* The sheet number. Its whole job is to make the list countable at a glance, which
                  is why it is the schedule's own index and not the property id. */}
              <td className="figure px-3 py-3 text-xs text-muted-foreground">
                {String(index + 1).padStart(2, '0')}
              </td>
              <td className="px-3 py-3 font-medium text-foreground">{property.name}</td>
              <td className="px-3 py-3 text-sm text-muted-foreground">{taken ? TAKEN_LISTING_NOTICE : property.location}</td>
              <td className="figure px-3 py-3 text-right text-sm">{taken ? '—' : property.bedrooms ?? '—'}</td>
              <td className="figure px-3 py-3 text-right text-sm">{taken ? '—' : property.bathrooms ?? '—'}</td>
              <td className="figure px-3 py-3 text-right text-sm">{taken ? '—' : property.floorArea ?? '—'}</td>
              <td className="figure whitespace-nowrap px-3 py-3 text-right text-sm font-medium text-foreground">
                {taken ? '—' : formatPropertyPrice(property)}
              </td>
              <td className="px-3 py-3">
                <StatusMark hue={propertyStatusHue(property.status)} label={property.status} />
              </td>
              {onToggleCompare ? <td className="px-1 py-0">{taken ? null : compareTick(property, 'table')}</td> : null}
            </tr>
          ); })}
        </tbody>
      </table>
    </div>
    </>
  );
}
