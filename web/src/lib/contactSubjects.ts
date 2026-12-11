/**
 * The Contact Us subjects and the team each goes to (team QA 2026-11-01, QG-5). One list, read by
 * the form and by `/api/contact`, so the two cannot disagree. Pure, so the route and the tests can
 * import it without the client Firebase SDK.
 */
export const CONTACT_SUBJECT_DEPARTMENT = {
  'Residential Inquiry': 'broker',
  'Industrial Inquiry': 'broker',
  'Commercial Inquiry': 'broker',
  'Financial Inquiry': 'accountant',
  'Venues & Events Inquiry': 'marketing',
} as const;

export const CONTACT_SUBJECTS = Object.keys(CONTACT_SUBJECT_DEPARTMENT) as (keyof typeof CONTACT_SUBJECT_DEPARTMENT)[];

/**
 * An address safe to put in a `mailto:` link. The Contact form takes this field from anyone, so a
 * looser shape would let `a@b.co?bcc=x@y.z` add recipients or text to the staff member's email.
 */
export function isPlainEmail(value: string | undefined): boolean {
  return /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value ?? '');
}

/** `/api/contact` stores `[Subject] message`, on old records too; no other path writes that shape. */
export function isContactFormInquiry(message: string | undefined): boolean {
  return /^\[[^\]]+\] /.test(message ?? '');
}
