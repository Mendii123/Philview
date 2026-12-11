'use client';
import React from 'react';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { MapPin, Box, Heart } from 'lucide-react';
import { Property } from './data/mockData';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { formatPropertyPrice } from '@/lib/propertyPricing';
import { PropertyStatus } from '@/components/PropertyStatus';
import { sanitizePropertyFeaturesAndTags } from '@/lib/propertyDetails';
import { TAKEN_LISTING_NOTICE } from '@/lib/listingAccess';
import { LOT_PLACEHOLDER_IMAGE, resolvePropertyImage } from '@/lib/propertyImages';

interface PropertyCardProps {
  property: Property;
  onViewDetails?: (property: Property) => void;
  onScheduleViewing?: (property: Property) => void;
  showActions?: boolean;
  showPrice?: boolean;
  /**
   * Wishlist state (C33). The control renders only when `onToggleSave` is present, so
   * a surface that cannot report what the tap did never draws one.
   */
  isSaved?: boolean;
  onToggleSave?: (property: Property) => void;
  /** Another customer's house (one buyer per house): photo, name and status only. */
  restricted?: boolean;
  /** Respondent feedback 2026-10-27 (item 14): the card's "Compare" tick. Absent = no tick. */
  compareSelected?: boolean;
  onToggleCompare?: (property: Property) => void;
}

export function PropertyCard({
  property,
  onViewDetails,
  onScheduleViewing,
  showActions = true,
  showPrice = true,
  isSaved = false,
  onToggleSave,
  restricted = false,
  compareSelected = false,
  onToggleCompare,
}: PropertyCardProps) {
  const compareInputId = React.useId();
  const formatPrice = formatPropertyPrice;

  // `getStatusColor()` lived here and hand-rolled a fourth convention -- `#3BAE4A` green,
  // `#F4C542` fill with `#E67E22` text, `red-100`/`red-600` -- against `statusColors.ts`'s
  // `#16a34a` / `#eab308` / `#dc2626`. On `/properties` a card's green and that same property's
  // own parcel on the map beside it were different greens, which is exactly the defect Q54 was
  // written to end; Q54 unified the two map surfaces and never reached the card.

  const imageSrc = resolvePropertyImage(property.type, property.image, property.images);

  const hasModel = !restricted && !!(property.modelUrl ?? property.glbUrl ?? property.arModelUrl);

  // The hover was `scale-[1.025]` + `-translate-y-1.5` + `shadow-2xl` + a primary-tinted glow
  // + a 2px primary ring -- lift, grow and glow, four overlapping affordances for one piece of
  // information ("this is the one under your cursor"). That gesture is the single most
  // consumer-app moment left in the app and the exact thing the survey direction is against:
  // a card on a plan does not rise off the paper.
  //
  // Replaced by the rule itself responding. `Card` already draws a 1px border, so
  // `hover:border-primary` darkens the line that is already there to the Philstar navy -- no
  // new geometry, no second edge, nothing moves. `transition-colors` rather than
  // `transition-all`, because with the transform gone there is nothing else left to animate
  // and `all` would have quietly kept animating layout.
  return (
    // `h-full flex flex-col` + `flex-1` on the content is what keeps the action row on the
    // card's bottom edge. A CSS grid already stretches every card in a row to the tallest,
    // but the card's own children were laid out at their natural heights, so a card with
    // fewer feature badges or a shorter description put its buttons partway up and left dead
    // space beneath -- three cards in a row, three different button baselines. On a drawing
    // where every figure is meant to line up, that reads as a rendering fault.
    <Card
      className={restricted ? 'flex h-full flex-col overflow-hidden' : 'group flex h-full flex-col overflow-hidden cursor-pointer transition-colors duration-200 ease-out hover:border-primary'}
      onClick={restricted ? undefined : () => onViewDetails?.(property)}
    >
      <CardHeader className="p-0">
        <div className="relative overflow-hidden">
          <ImageWithFallback
            src={imageSrc}
            alt={imageSrc === LOT_PLACEHOLDER_IMAGE ? `${property.name} — parcel illustration` : property.name}
            className="w-full h-48 bg-muted object-cover transition-transform duration-500 ease-out group-hover:scale-110"
          />

          {/* Gradient overlay that reveals on hover */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

          {/* Wishlist toggle. Sits on the image rather than in the title row: that row is
              a flex the status Badge already shares, and the card is itself clickable, so
              the control needs its own stopPropagation anyway. */}
          {/* A taken house can still be UN-saved, never newly saved. */}
          {onToggleSave && (!restricted || isSaved) && (
            <button
              type="button"
              aria-label={
                isSaved
                  ? `Remove ${property.name} from your saved properties`
                  : `Save ${property.name} to your saved properties`
              }
              aria-pressed={isSaved}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(property);
              }}
              className="absolute top-2.5 left-2.5 rounded-control border bg-card/95 p-2 text-foreground transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {/* The ICON changes with the state, not only its colour — a control that
                  merely recolours reads as inert, which is what provokes repeat-tapping. */}
              <Heart
                className={`h-4 w-4 ${isSaved ? 'fill-current text-destructive' : 'text-foreground'}`}
              />
            </button>
          )}

          {/* 3D model badge */}
          {hasModel && (
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-control border bg-card/95 px-2 py-1 text-xs font-medium text-foreground">
              <Box className="h-3 w-3" />
              3D
            </div>
          )}

          {/* Hover CTA that slides up from bottom */}
          {!restricted && <div className="absolute bottom-0 left-0 right-0 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out px-3 pb-3 pt-6 bg-gradient-to-t from-black/70 to-transparent">
            <p className="text-white text-xs font-medium text-center">
              {hasModel ? '✦ Click to view details & 3D model' : 'Click to view details'}
            </p>
          </div>}
        </div>
      </CardHeader>

      {/* Q87 L2: a column, with the price pushed to its foot. Cards with a shorter description or
          fewer badges put their price higher up, so a row of cards showed three price baselines. */}
      <CardContent className="flex flex-1 flex-col p-4">
        <CardTitle className="mb-2 flex items-center gap-2">
          {property.name}
          <PropertyStatus status={property.status} className="text-xs font-normal" />
        </CardTitle>
        {restricted ? (
          <p className="text-sm text-muted-foreground">{TAKEN_LISTING_NOTICE}</p>
        ) : (<>
        <div className="flex items-center text-muted-foreground mb-2">
          <MapPin className="h-4 w-4 mr-1" />
          <span className="text-sm">{property.location}</span>
        </div>
        <p className="text-sm text-muted-foreground mb-3 line-clamp-2">{property.description}</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {/* Sanitised (B71): a spec-shaped feature like "2 Bedrooms" can disagree with the
              structured bedrooms count the detail page shows for the same house. */}
          {sanitizePropertyFeaturesAndTags(property).features.slice(0, 3).map((feature, index) => (
            <Badge key={index} variant="secondary" className="text-xs">
              {feature}
            </Badge>
          ))}
        </div>
        {/* The headline price. In a grid of cards these stack vertically at the same x, so
            tabular digits make the column of prices comparable at a glance -- which is the
            point of the schedule the card grid is eventually replaced by. */}
        {showPrice && (
          <div className="figure mt-auto text-2xl font-bold text-primary-ink">{formatPrice(property)}</div>
        )}
        {onToggleCompare && (
          <label
            htmlFor={compareInputId}
            className="mt-auto flex min-h-11 w-fit cursor-pointer items-center gap-2 pt-3 text-sm text-muted-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              id={compareInputId}
              type="checkbox"
              className="h-4 w-4 accent-[var(--primary)]"
              aria-label={`Compare ${property.name}`}
              checked={compareSelected}
              onChange={() => onToggleCompare(property)}
            />
            Compare
          </label>
        )}
        </>)}
      </CardContent>

      {showActions && !restricted && (
        <CardFooter className="p-4 pt-0 flex gap-2">
          {onViewDetails && (
            <Button
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                onViewDetails(property);
              }}
              className="flex-1"
            >
              {hasModel ? 'Details & 3D' : 'View Details'}
            </Button>
          )}
          {onScheduleViewing && property.status === 'Available' && (
            <Button
              onClick={(e) => {
                e.stopPropagation();
                onScheduleViewing(property);
              }}
              className="flex-1"
            >
              Schedule Viewing
            </Button>
          )}
        </CardFooter>
      )}
    </Card>
  );
}
