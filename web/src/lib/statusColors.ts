import type { Property } from '@/components/data/mockData';

/**
 * The one colour convention for "is this thing for sale?", shared by every surface that draws it.
 *
 * ## Why this file exists (Q54)
 *
 * Property status was drawn in **three different conventions on web**, and two of them rendered on
 * the *same* Google Map:
 *
 * | surface | Available | Reserved | Sold |
 * |---|---|---|---|
 * | `PropertyDetailPage` badge | emerald | amber | red |
 * | `PropertyMapView` pins + legend | brand blue `#2E5D9F` | gold `#F4C542` | grey `#D9D9D9` |
 * | `LotMapView` / `SitePlanOverlay` parcels | green | yellow | red |
 *
 * So on `/properties` in Map view a buyer saw **blue** property pins sitting on top of **green**
 * available parcels, with a legend explaining that blue meant available — while the polygon
 * underneath said the same thing in a different colour. The brand palette had been used where a
 * *semantic* one was needed: `#2E5D9F` is simply the Philstar navy, and it carries no meaning about
 * availability.
 *
 * ## Why green/amber/red won rather than the brand colours
 *
 * It was **already the written-down convention** — `LotMapView.tsx`'s own comment cites the lot-map
 * spec for it — and it was already implemented on three of the four surfaces, including **Android's
 * `SitePlanView.kt`, whose lot colours are numerically identical to web's** (`0x8C16A34A` is
 * `rgba(22,163,74,0.55)`). Changing the lot maps to brand colours would have meant changing two
 * platforms to match one outlier, and would have replaced a meaningful palette with a decorative one.
 *
 * So this is not a new decision; it is the existing decision applied to the surface that missed it.
 *
 * ## Note on `Sold`
 *
 * Grey (`#D9D9D9`) for sold was defensible on its own terms — de-emphasising what you cannot buy.
 * It is still not what the other three surfaces do, and a buyer reading one legend should not have
 * to learn a second. Red it is; the pin's reduced opacity does the de-emphasis instead.
 *
 * **`STATUS_HUES` values are the full-opacity form of the lot palette's fills**, so a pin and the
 * parcel beneath it are the same hue rather than merely the same family.
 * `src/__tests__/statusColors.test.ts` pins that relationship by parsing `LotMapView.tsx`.
 */
export const STATUS_HUES = {
  Available: '#16a34a',
  Reserved: '#eab308',
  Sold: '#dc2626',
} as const;

/** Darker companion, for a border or a label that must sit on the hue above. */
export const STATUS_EDGES = {
  Available: '#15803d',
  Reserved: '#a16207',
  Sold: '#b91c1c',
} as const;

export type KnownPropertyStatus = keyof typeof STATUS_HUES;

/**
 * An unknown status renders as **Available**, matching the prior behaviour of `PropertyMapView`'s
 * `default:` branch so this refactor changes no case it did not intend to.
 *
 * Note this is the opposite of the lot map's rule, where an unrecognised status maps to
 * `not-available` — and the asymmetry is deliberate. A *lot* is a real parcel someone may have
 * bought, so the safe failure is refusing to offer it. A *property* is a house design in PMDI's
 * catalogue; hiding one because its status string is unrecognised removes a listing staff meant to
 * publish. Different objects, different safe directions.
 */
export function propertyStatusHue(status: Property['status'] | string | undefined): string {
  return STATUS_HUES[status as KnownPropertyStatus] ?? STATUS_HUES.Available;
}

/**
 * The same three statuses as a **badge**, for every surface that prints the word rather than
 * painting a pin.
 *
 * ## Why this exists (2026-09-14) — Q54 fixed the maps and stopped there
 *
 * Q54 introduced this module and unified the two *map* surfaces onto it. Measured afterwards,
 * `grep -rln statusColors src` returned **one** consumer, and web was still carrying **four**
 * conventions for one property's status:
 *
 * | surface | Available | Reserved | Sold |
 * |---|---|---|---|
 * | `PropertyMapView` pins + legend | `#16a34a` | `#eab308` | `#dc2626` |
 * | `PropertyCard` badge | `#3BAE4A` | `#F4C542` fill, `#E67E22` text | `red-100`/`red-600` |
 * | `PropertyDetailPage` badge | `emerald-100`/`700` | `amber-100`/`700` | `red-100`/`700` |
 * | `PropertyMapView` **badge** | `default` (brand navy) | `secondary` (gold) | `outline` |
 *
 * The fourth row is the sharp one: a shadcn `variant` switch returning **brand** colours, with no
 * semantic meaning at all, **inside the very file Q54 refactored** — the same "decorative palette
 * where a semantic one was needed" mistake Q54 was written to end, surviving three lines from its
 * own fix. On `/properties` a card's green and its parcel's green were different greens; open the
 * map's own info window and the badge went navy.
 *
 * ## The BADGE CLASSES ARE GONE (2026-09-15) -- status is drawn, not chipped
 *
 * This file used to export `STATUS_BADGE_CLASSES` / `propertyStatusBadgeClasses()`:
 * `bg-green-600/10 text-green-700 border-green-600/30` and siblings. Bench rejected that shape:
 *
 *   > "i dont like this type of color grading style where the outline of the box is like a line
 *   > and inside is lighter color of the outline. please make it different, i see it in almost
 *   > every vibe coded app i see."
 *
 * The tinted pill -- a 10 % fill under a 30 % border of the same hue -- is the default `Badge`
 * recipe in every shadcn starter, so it reads as generated no matter how considered the rest of
 * the page is. Exactly the Fraunces problem, on the last surface still carrying it. Q54's second
 * half had unified the COLOUR across four palettes and left the SHAPE alone.
 *
 * Status is now `PropertyStatus` (`src/components/PropertyStatus.tsx`): a solid square swatch in
 * the hue plus the label in plain foreground ink -- i.e. the same mark `STATUS_LEGEND` already
 * draws on the map. Badge and legend became one object, which is what the four-palette bug was
 * really about.
 *
 * **That also deleted a hand-kept duplication rather than guarding it.** Tailwind's JIT cannot
 * see a class built at runtime, so the old classes had to be spelled out as literals, which meant
 * `STATUS_BADGE_CLASSES` restated `STATUS_HUES` in palette-step form (`green-600` *is* `#16a34a`)
 * and `statusColors.test.ts` carried a `PALETTE_STEP` map whose only job was asserting the two
 * stayed in step. An inline `background` reads `STATUS_HUES` directly, so there is nothing left
 * to drift -- one less pairing, not one more test.
 *
 * The dark-mode note that used to sit here went with it: a `-700` text colour on a 10 %-opacity
 * fill needed per-status lightening to stay readable, and `text-foreground` on the page ground
 * needs none.
 */

/**
 * Payment-schedule status hues — a SEPARATE vocabulary, deliberately.
 *
 * Added 2026-09-15 when the tinted pill came off this badge too (`bg-red-100 text-red-700
 * border-red-200` and siblings). It shares the `StatusMark` SHAPE with property status and
 * nothing else: overdue/paid/active is a different domain object, exactly as Android keeps
 * `appointmentStatusColor` and `quotationStatusColor` separate from `propertyStatusColor`, and as
 * `DEVELOPER_GUIDE.md` says in as many words. Folding these into `STATUS_HUES` would be the four-palette
 * bug inverted — one palette where a per-domain one was needed.
 *
 * `overdue` and `paid` land on the same red and green as Sold/Available because those readings are
 * genuinely the same ("stop" / "fine"); `active` takes the brand blue already in `--primary` and
 * `--chart-1` rather than introducing a `blue-100` that exists nowhere else in the system.
 */
export const PAYMENT_SCHEDULE_HUES = {
  overdue: STATUS_HUES.Sold,
  paid: STATUS_HUES.Available,
  active: '#2E5D9F',
} as const;

/** Hue for a payment-schedule status; unknown/absent reads as `active`, the neutral in-progress case. */
export function paymentScheduleHue(status: string | null | undefined): string {
  return PAYMENT_SCHEDULE_HUES[status as keyof typeof PAYMENT_SCHEDULE_HUES]
    ?? PAYMENT_SCHEDULE_HUES.active;
}

/**
 * Appointment status hues -- a THIRD per-domain map, for the same reason there is a second.
 *
 * Pending/Confirmed/Completed/Cancelled is its own vocabulary: an appointment is not a parcel and
 * not a payment schedule, and Android keeps `appointmentStatusColor` separate from
 * `propertyStatusColor` for exactly this reason. Folding these into `STATUS_HUES` would be the
 * four-palette bug inverted -- one palette where a per-domain one was needed.
 *
 * The values are `STATUS_HUES` and `PAYMENT_SCHEDULE_HUES` BY REFERENCE, never copies, so a hue
 * change reaches every surface at once. The readings follow Android's `appointmentStatusColor`
 * (spec §5.1; final review #12 found them swapped): Confirmed is the green "good to go" and
 * Completed the blue "done, informational"; Cancelled is Sold's red and Pending Reserved's amber
 * -- "someone still has to act on this" is the same idea in both domains.
 */
export const APPOINTMENT_HUES = {
  Pending: STATUS_HUES.Reserved,
  Confirmed: STATUS_HUES.Available,
  Completed: PAYMENT_SCHEDULE_HUES.active,
  Cancelled: STATUS_HUES.Sold,
} as const;

/**
 * Hue for an estate LOT's status in the lot panel: the same three hues the site plan fills parcels
 * with (`LotMapView`'s LOT_STATUS_STYLE uses these values), and neutral for `not-available` --
 * the plan draws that slate, a "no" rather than a "stop" (final review #8).
 */
export function lotStatusHue(status: string | null | undefined): string {
  switch ((status ?? '').trim().toLowerCase()) {
    case 'available': return STATUS_HUES.Available;
    case 'reserved': return STATUS_HUES.Reserved;
    case 'sold': return STATUS_HUES.Sold;
    default: return NEUTRAL_HUE;
  }
}

/**
 * Every OTHER status vocabulary in the app, one map per domain (2026-09-26 UI audit, S2).
 *
 * Before this, inquiry / document-request / quotation / interior / approval / account / transaction
 * / event status was drawn as a shadcn Badge whose colour was whichever variant the author reached
 * for -- a "New" inquiry was `destructive` red on one dashboard and gold on another. These maps put
 * each status on the SAME four readings the property and payment maps already use, by reference:
 * waiting (someone must act) = Reserved's amber, in progress = the brand blue, done = Available's
 * green, refused/stopped = Sold's red. Separate maps per domain for the reason `APPOINTMENT_HUES`
 * gives -- a shared map would be the four-palette bug inverted -- but no new colours.
 *
 * Keys are lower-case and lookup is case-insensitive, because Firestore holds both `Pending`
 * (interiors, appointments) and `pending` (approvals, schedules). An unknown or missing status is
 * NEUTRAL, never a "done" green: a typo in data must not read as resolved.
 */
export const NEUTRAL_HUE = 'var(--muted-foreground)';

const WAITING = STATUS_HUES.Reserved;
const IN_PROGRESS = PAYMENT_SCHEDULE_HUES.active;
const DONE = STATUS_HUES.Available;
const STOPPED = STATUS_HUES.Sold;

export type StatusDomain =
  | 'inquiry'
  | 'appointment'
  | 'request'
  | 'quotation'
  | 'interior'
  | 'approval'
  | 'account'
  | 'transaction'
  | 'event'
  | 'schedule'
  | 'progress';

export const DOMAIN_STATUS_HUES: Record<StatusDomain, Readonly<Record<string, string>>> = {
  // Android's inquiryStatusColor also reads "open" and "in-progress"; "closed" stays neutral there.
  inquiry: { new: WAITING, open: WAITING, 'in progress': IN_PROGRESS, 'in-progress': IN_PROGRESS, resolved: DONE },
  appointment: {
    pending: APPOINTMENT_HUES.Pending,
    confirmed: APPOINTMENT_HUES.Confirmed,
    completed: APPOINTMENT_HUES.Completed,
    cancelled: APPOINTMENT_HUES.Cancelled,
    canceled: APPOINTMENT_HUES.Cancelled,
  },
  // `cancelled` (the customer withdrew it) is NEUTRAL by omission: nobody waits on it, it is not done.
  request: { requested: WAITING, approved: IN_PROGRESS, delivered: DONE, rejected: STOPPED },
  // Android: "Expired stays amber -- a quotation lapsing is not a failure". `sent` is waiting on the
  // customer (Android leaves it neutral by omission; amber is the reading the rest of web uses).
  quotation: { sent: WAITING, accepted: DONE, declined: STOPPED, rejected: STOPPED, expired: WAITING },
  interior: { pending: WAITING, approved: DONE, rejected: STOPPED },
  approval: { pending: WAITING, approved: DONE, rejected: STOPPED },
  // Archived = blocked from signing in: a stop, not a neutral.
  account: { active: DONE, archived: STOPPED },
  transaction: { completed: DONE, cancelled: STOPPED, voided: STOPPED },
  event: {
    pending: WAITING,
    confirmed: IN_PROGRESS,
    completed: DONE,
    cancelled: STOPPED,
    rescheduled: WAITING,
    'no-show': STOPPED,
  },
  schedule: {
    active: PAYMENT_SCHEDULE_HUES.active,
    pending: WAITING,
    overdue: PAYMENT_SCHEDULE_HUES.overdue,
    paid: PAYMENT_SCHEDULE_HUES.paid,
  },
  // QA #22 purchase steps. "pending" (not started) and "not-applicable" stay NEUTRAL by omission:
  // neither is waiting on anyone, and neither is done.
  progress: { 'in-progress': IN_PROGRESS, done: DONE },
};

/** The hue for a status in a domain; unknown/absent -> `NEUTRAL_HUE`. */
export function domainStatusHue(domain: StatusDomain, status: string | null | undefined): string {
  const key = status?.trim().toLowerCase();
  return (key && DOMAIN_STATUS_HUES[domain][key]) || NEUTRAL_HUE;
}

/**
 * Notice tones, and they deliberately REUSE the status hues rather than adding a palette.
 *
 * Added 2026-09-15 with `Notice`. A success banner, a warning banner and an "available" parcel
 * are the same three semantic ideas the app already had a palette for -- green means fine, amber
 * means attention, red means stop -- so introducing `emerald-200/emerald-50/emerald-900` for
 * banners was a second convention for a decision already made. That is the same mistake Q54 found
 * four times over for property status; this keeps it from happening a fifth.
 *
 * The values are `STATUS_HUES` by reference, not by copy, so a hue change reaches both surfaces.
 */
export const NOTICE_TONE_HUES = {
  success: STATUS_HUES.Available,
  warning: STATUS_HUES.Reserved,
  error: STATUS_HUES.Sold,
} as const;

export type NoticeTone = keyof typeof NOTICE_TONE_HUES;

/** The bar colour for a notice tone; unknown tones fall back to `warning` (attention, not alarm). */
export function noticeToneHue(tone: NoticeTone | string | undefined): string {
  return NOTICE_TONE_HUES[tone as NoticeTone] ?? NOTICE_TONE_HUES.warning;
}

/** The legend rows, in the order a buyer reads them: most available first. */
export const STATUS_LEGEND: ReadonlyArray<{ status: KnownPropertyStatus; hue: string }> = [
  { status: 'Available', hue: STATUS_HUES.Available },
  { status: 'Reserved', hue: STATUS_HUES.Reserved },
  { status: 'Sold', hue: STATUS_HUES.Sold },
];
