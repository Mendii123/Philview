'use client';
import React, { useMemo } from 'react';
import { AdvancedMarker } from '@/components/ui/advanced-marker';
import { AMENITIES, amenityStyle, type Amenity } from '@/lib/amenities';
import { amenityIconSvg } from '@/lib/amenityIcons';

/**
 * PMDI's nearby establishments, drawn on the map as Philview's own markers.
 *
 * **These deliberately do not look like Google's POI pins.** Google labels its own businesses on the
 * same tiles, and before this existed a buyer looking at "Daniella's Shop" or "Casa Eliseya" had no
 * way to tell Google's labels from the developer's curated list — which is the whole value of the
 * list. So each of these is a flat, squared-off pill in the Philview palette with a category tag and
 * the distance PMDI quoted: nothing Google draws looks like that.
 *
 * **Coordinates and the six deliberate omissions are documented in `src/lib/amenities.ts`** — read
 * that before adding a pin, because the geocoding was validated against the spreadsheet's own
 * distance column and a wrong pin is worse than a missing one.
 */

export type AmenityMarkersProps = {
  /** Current map zoom. Markers hide below [MIN_ZOOM] — at province scale they pile into a blob. */
  zoom: number;
  /** Category filter; `null` shows every category. */
  activeCategory?: string | null;
  selectedName?: string | null;
  onSelect?: (amenity: Amenity | null) => void;
};

/**
 * Below this the markers are hidden.
 *
 * At zoom 11 and out, the furthest entries (the airport at 12.5 km, Philippine Arena at 14.2 km) and
 * the nearest (Ganchan at 0.55 km) collapse into one unreadable cluster. There is deliberately no
 * UPPER bound: zoomed right into the estate the nearer pins are still on screen and still useful,
 * and the ones that are not simply fall outside the viewport for free.
 *
 * **Raised 12 → 14 on 2026-09-14, to match `ESTATE_DETAIL_MIN_ZOOM`.** This was found by looking at
 * the map rather than by reasoning about it: at zoom 13 the plan has already collapsed to its badge,
 * and 25 amenity pills were still drawing — so the one thing the far-zoom view exists to show, *the
 * estate*, was buried under a screenful of labels for shops several kilometres away. The two
 * thresholds are answering the same question ("are we close enough for estate-scale detail?"), so
 * they move together: below 14 the map shows where the estate is and nothing competing with it.
 *
 * Keep this equal to `ESTATE_DETAIL_MIN_ZOOM` unless there is a reason to split them.
 */
export const AMENITY_MIN_ZOOM = 14;

function buildPill(amenity: Amenity, isSelected: boolean): HTMLElement {
  const { glyph, color } = amenityStyle(amenity.category);
  const wrap = document.createElement('div');
  wrap.style.cssText = [
    'display:flex',
    'align-items:center',
    'gap:6px',
    `padding:${isSelected ? '3px 9px 3px 3px' : '3px'}`,
    'border-radius:6px',
    `background:${isSelected ? '#1B2C48' : 'rgba(255,255,255,0.97)'}`,
    `color:${isSelected ? '#ffffff' : '#1B2C48'}`,
    `border:1.5px solid ${isSelected ? '#F4C542' : color}`,
    'box-shadow:0 2px 6px rgba(0,0,0,0.35)',
    'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
    'font-size:11px',
    'line-height:1.15',
    'white-space:nowrap',
    'cursor:pointer',
    'transform:translateY(-2px)',
  ].join(';');

  // The pictogram replaces the `MALL`/`HOSP` text tag, but the glyph is NOT dropped -- it stays as
  // the accessible name, and that now carries more weight than it used to.
  //
  // **Unselected markers are the GLYPH ALONE (2026-09-17).** Twenty-five name-and-distance pills
  // covered the map they were annotating -- the estate itself was behind a wall of labels for
  // shops kilometres away, which is the exact failure the zoom floor was already added to fight.
  // The name is one tap away: `onSelect` opens the panel in `PropertyMapView` that has always
  // shown category, name and distance, and the selected pill expands to the full label.
  //
  // **The picture is still never the only carrier of meaning.** The `aria-label` below names the
  // category, the `title` on the marker names the amenity and its distance, and the panel states
  // all three in words. What was dropped is the label drawn on the map, not the information.
  const tag = document.createElement('span');
  tag.innerHTML = amenityIconSvg(amenity.category);
  tag.setAttribute('role', 'img');
  tag.setAttribute('aria-label', `${amenity.category} (${glyph})`);
  tag.title = amenity.category;
  tag.style.cssText = [
    `background:${color}`,
    'color:#ffffff',
    'display:inline-flex',
    'align-items:center',
    'justify-content:center',
    'padding:4px',
    'border-radius:4px',
    'width:21px',
    'height:21px',
    'flex:0 0 auto',
  ].join(';');

  wrap.appendChild(tag);

  // Only the selected marker spells itself out on the map.
  if (isSelected) {
    const text = document.createElement('span');
    text.style.cssText = 'display:flex;flex-direction:column';
    const name = document.createElement('strong');
    name.textContent = amenity.name;
    name.style.cssText = 'font-weight:600;font-size:11px';
    const dist = document.createElement('span');
    dist.textContent = `${amenity.distanceKm} km`;
    dist.style.cssText = 'font-size:9.5px;opacity:0.75';
    text.appendChild(name);
    text.appendChild(dist);
    wrap.appendChild(text);
  }

  return wrap;
}

export function AmenityMarkers({
  zoom,
  activeCategory = null,
  selectedName = null,
  onSelect,
}: AmenityMarkersProps) {
  const visible = useMemo(
    () => AMENITIES.filter((a) => !activeCategory || a.category === activeCategory),
    [activeCategory]
  );

  if (zoom < AMENITY_MIN_ZOOM) return null;

  return (
    <>
      {visible.map((amenity) => {
        const isSelected = amenity.name === selectedName;
        return (
          <AdvancedMarker
            key={amenity.name}
            position={{ lat: amenity.lat, lng: amenity.lng }}
            title={`${amenity.name} — ${amenity.distanceKm} km (${amenity.category})`}
            zIndex={isSelected ? 400 : 300}
            content={buildPill(amenity, isSelected)}
            onClick={() => onSelect?.(isSelected ? null : amenity)}
          />
        );
      })}
    </>
  );
}
