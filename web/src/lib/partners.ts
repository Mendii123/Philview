/**
 * PMDI's joint-venture partners and affiliates.
 *
 * ## Why this file exists
 *
 * `LandingPage.tsx` and `AboutPage.tsx` each declared their own
 * `Array.from({ length: 8 }, () => 'Partner Logo')` and each rendered eight dashed boxes reading
 * **PARTNER LOGO**. Both were **live on the public site** until 2026-09-14, and the duplication is
 * why: fixing the homepage would have left the About page still showing them, and nothing connected
 * the two.
 *
 * A placeholder that *renders* looks deliberate, which is how these survived. A visibly unfinished
 * section is worse than no section — it tells a prospective buyer the developer has no partners
 * worth naming.
 *
 * ## The list is empty on purpose
 *
 * Both sections render only when it has entries (`PROJECT_PARTNERS.length > 0`), so an empty list
 * means the section is absent rather than empty. **Do not restore a placeholder array to make the
 * section appear.** Add real partners here — one edit turns it back on in both places — and
 * `src/__tests__/landingPlaceholders.test.ts` fails if the old shape comes back.
 *
 * `logoUrl` is optional: a partner with a name but no asset yet renders as its name, which is
 * honest, where a grey box is not.
 */
export interface ProjectPartner {
  /** Display name, and the React key. Required — a logo with no name is not accessible. */
  name: string;
  /** Optional logo. Omit until PMDI supplies a real asset; the name renders instead. */
  logoUrl?: string;
}

export const PROJECT_PARTNERS: ProjectPartner[] = [];

/** Whether the partners section should render at all. */
export function hasProjectPartners(): boolean {
  return PROJECT_PARTNERS.length > 0;
}
