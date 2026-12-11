/**
 * What Philview actually does, for the logged-out site.
 *
 * **Single source for the landing section and the `/features` page**, so the two cannot drift into
 * advertising different products — the same reason `companyInfo.ts` exists for contact details.
 *
 * **Every claim here is deliberately scoped to what the system really does**, because
 * `PHILVIEW_System_Scope.md` §14 is explicit about what it does not, and a marketing page
 * that overstates it is the easiest possible thing for a defence panel to disprove by clicking:
 *
 * - AR is **Android only** and **interior/furniture only** — no exterior or structural changes, and
 *   none of it on web (`ar`/`ar-modes` are not even declared in the TypeScript, so `tsc` enforces it).
 * - Philip **escalates to staff** and never approves anything, and never invents a price or a policy.
 * - There are **no online payments** anywhere in the product. Financial screens are read-only for
 *   customers, and the copy says "view", never "pay".
 * - The site plan shows availability **read from live records**, not from the drawing, which bakes
 *   it in and would be wrong the day a parcel sells.
 *
 * `platform` drives the badge on each card, so a visitor reading on a laptop is told plainly which
 * capabilities need the phone rather than discovering it after signing up.
 */

export type FeaturePlatform = 'both' | 'android' | 'web';

export interface PlatformFeature {
  id: string;
  /** Lucide icon name, resolved by the component so this file stays free of React. */
  icon: string;
  title: string;
  /** One line for the landing grid. */
  summary: string;
  /** The fuller explanation on /features. */
  detail: string;
  platform: FeaturePlatform;
  /** The honest limit. Rendered as its own line, never buried in the detail. */
  scopeNote?: string;
  /**
   * Who the capability is *for*, which is not the same question as which platform it runs on.
   *
   * **The landing page shows `customer` only.** A logged-out visitor is a prospective buyer; the
   * internal approval queue is not a reason for them to sign up, and putting it on the front page
   * advertises PMDI's back office to people who will never see it. `/features` still shows
   * everything, because a reader who clicked through to the full capability list is asking what the
   * system does in total, and the staff-facing half is where the financial-integrity claim comes
   * from.
   *
   * **Defaults to `customer` when absent**, so a feature added without thinking about this appears
   * on the front page rather than silently vanishing from it -- the safe failure for a marketing
   * page is showing too much to the author, not too little to the visitor.
   *
   * Deliberately NOT derived from `platform === 'web'`: that selects the same single row today, but
   * a web-only *customer* feature would then be hidden for the wrong reason.
   */
  audience?: 'customer' | 'staff';
}

export const PLATFORM_FEATURES: PlatformFeature[] = [
  {
    id: 'ar',
    icon: 'Box',
    title: 'See the furniture before you buy',
    summary:
      'Place real furniture models inside a unit in augmented reality, at true scale, on your own phone.',
    detail:
      'Point your phone at the room and put a sofa, a bed or a dining set where it would actually go. '
      + 'Models are placed at real-world scale, so a piece that does not fit does not fit on screen '
      + 'either. Save the layout, then ask PMDI to review it.',
    platform: 'android',
    scopeNote: 'Android only, and interior furnishing only — Philview does not model structural or exterior changes.',
  },
  {
    id: 'philip',
    icon: 'MessageSquare',
    title: 'Philip, the assistant that hands you to a person',
    summary:
      'Ask about listings, appointments or your balance in plain language, day or night.',
    detail:
      'Philip answers from PMDI’s own records — properties, your appointments, your account — and '
      + 'can open the right screen or start a booking for you. Anything that changes a real record '
      + 'asks you to confirm first.',
    platform: 'both',
    scopeNote:
      'Philip never approves anything and never quotes a price or policy it cannot source. Decisions stay with PMDI staff.',
  },
  {
    id: 'site-plan',
    icon: 'Map',
    title: 'The real subdivision plan, with live availability',
    summary:
      'Browse Malolos Heights Estate on PMDI’s own survey plan and tap any parcel for its block, lot, area and rate.',
    detail:
      'The plan is registered onto the map at its true position, so what you see is where it is. '
      + 'Availability is read from live records rather than from the drawing, which means a parcel '
      + 'that sold this morning shows as sold this afternoon. PMDI markets the land itself as well '
      + 'as the house designs, so a lot is something you can enquire about in its own right.',
    platform: 'both',
    scopeNote:
      'Looking and enquiring only. No parcel can be held, reserved or paid for online — PMDI staff handle every reservation.',
  },
  {
    id: 'image-search',
    icon: 'Camera',
    title: 'Search by photograph',
    summary: 'Upload a house you like and get the closest matches in PMDI’s catalogue.',
    detail:
      'Photograph a home, a façade or a magazine page and Philview ranks the catalogue by visual '
      + 'similarity, which is faster than guessing which filter describes what you have in mind.',
    platform: 'both',
  },
  {
    id: 'portal',
    icon: 'Receipt',
    title: 'Your money, itemised and readable',
    summary:
      'Every payment, your schedule and what is still outstanding — per property, not one lump figure.',
    detail:
      'See the contract price, what you have paid, what is left and when the next payment falls due. '
      + 'Buy a second property and it gets its own schedule rather than blurring into the first.',
    platform: 'both',
    scopeNote:
      'Viewing only. Philview processes no payments of any kind — settlement stays with PMDI directly.',
  },
  {
    id: 'appointments',
    icon: 'CalendarCheck',
    title: 'Book a viewing and watch it get answered',
    summary: 'Request a viewing or a consultation, then follow it through to confirmation.',
    detail:
      'Pick a property or an estate lot, choose a time, and the request goes to the right department. '
      + 'You see it move from pending to confirmed, and you are notified when it does.',
    platform: 'both',
  },
  {
    id: 'documents',
    icon: 'FileText',
    title: 'Ask for documents without chasing anyone',
    summary: 'Request a copy of a contract or a financial record and track the response.',
    detail:
      'Submit the request in the app; the accountant approves, rejects or marks it delivered, and the '
      + 'reason comes back to you in writing rather than over the phone.',
    platform: 'both',
    scopeNote: 'A person prepares and issues every document. Nothing is generated automatically.',
  },
  {
    id: 'oversight',
    icon: 'ShieldCheck',
    title: 'Two people sign off on anything that matters',
    summary:
      'Financial records, new listings and new staff accounts all need a second approval before they take effect.',
    detail:
      'Philview uses maker-checker separation of duties: the person who submits a sensitive change is '
      + 'never the person who approves it. That is why a figure you see in your account can be '
      + 'trusted — it passed through two sets of hands.',
    platform: 'web',
    audience: 'staff',
    scopeNote: 'Staff-facing. Customers see the result, not the approval queue.',
  },
];

/**
 * The customer-facing subset, which is what the logged-out landing page advertises.
 *
 * Separate exported constant rather than an inline `.filter()` at the call site, so the landing
 * page and any future customer-facing surface cannot disagree about what a visitor is shown.
 */
export const CUSTOMER_FEATURES: PlatformFeature[] = PLATFORM_FEATURES.filter(
  (feature) => (feature.audience ?? 'customer') === 'customer'
);
