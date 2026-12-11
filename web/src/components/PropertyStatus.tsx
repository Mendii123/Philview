import { propertyStatusHue } from '@/lib/statusColors';
import { StatusMark } from '@/components/StatusMark';
import type { Property } from '@/components/data/mockData';

/**
 * A property's status, drawn the way the site plan's own legend draws it: a solid square swatch
 * in the status hue, followed by the label in plain foreground ink.
 *
 * ## Why this replaced the badge classes (2026-09-15)
 *
 * Q54's second half unified four competing status palettes onto one set of hues, but it kept the
 * *shape* shadcn ships: a tinted pill -- `bg-green-600/10 text-green-700 border-green-600/30`,
 * i.e. a 10 %-opacity fill with a 30 %-opacity border of the same hue and darker text. Bench
 * rejected it on sight, and the reason is worth recording because it is not a taste call:
 *
 *   > "i dont like this type of color grading style where the outline of the box is like a line
 *   > and inside is lighter color of the outline. please make it different, i see it in almost
 *   > every vibe coded app i see."
 *
 * He is right, and it is the same class of problem as Fraunces. That tinted-pill badge is the
 * default `Badge` recipe in every shadcn/Tailwind starter, so it is a **tell** -- it marks the
 * page as generated regardless of how considered everything around it is. The survey direction
 * exists precisely to remove those tells, and status was the last surface still carrying one.
 *
 * ## Why a swatch, specifically
 *
 * A subdivision plan does not put a chip around a status; it fills the parcel and keys the fill
 * in a legend. `PropertyMapView` already draws exactly that -- `STATUS_LEGEND` renders a solid
 * square per status. So this is not a new invention: it makes the badge **the same object as the
 * legend**, which is the thing the four-palette bug was really about. A buyer now reads one mark
 * on the map, on the card, on the detail page and in the schedule.
 *
 * It also deletes a hand-kept pairing. The old classes had to be written as literals because
 * Tailwind's JIT cannot see a class built at runtime, so `STATUS_BADGE_CLASSES` duplicated
 * `STATUS_HUES` in palette-step form (`green-600` *is* `#16a34a`) and `statusColors.test.ts`
 * existed partly to assert that duplication stayed true. An inline `background` reads the hue
 * directly, so the duplication and its test are simply gone rather than guarded.
 *
 * ## The one prop, and why it is not a style choice
 *
 * `plaque` is for the single call site that sits **over photography** -- `PropertyMapView`'s info
 * window, `absolute top-2 left-2` on a property image. Foreground ink on an arbitrary photo is
 * unreadable, so there it gets a solid `bg-card` ground and the standard hairline rule. That is a
 * legibility floor, not a variant to reach for: a plaque with a rule is the same title-block
 * device used elsewhere, and a *solid* ground is what keeps it from becoming the tinted pill
 * again. The other two call sites sit on a known surface and take no container at all.
 *
 * Colour here is redundant encoding -- the word is always present, so the swatch is decorative
 * and is `aria-hidden`. That is deliberate: status must never depend on hue alone.
 */
export function PropertyStatus({
  status,
  plaque = false,
  className = '',
}: {
  status: Property['status'] | string | undefined;
  plaque?: boolean;
  className?: string;
}) {
  // The SHAPE lives in `StatusMark` so the payment-schedule vocabulary can share it without
  // sharing these hues. See that file for why the split runs that way round.
  return (
    <StatusMark hue={propertyStatusHue(status)} label={status} plaque={plaque} className={className} />
  );
}
