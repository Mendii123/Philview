/**
 * The pure rules of a quotation, split out of `quotations.ts` (which imports the client Firebase SDK)
 * so Philip's server-side knowledge corpus can state them without booting that SDK on the server
 * (Philip Grounded Core Plan, Phase 1). `quotations.ts` re-exports them.
 */

/** A quotation is valid for this many days from the day it is issued (`createQuotation`). */
export const QUOTATION_VALIDITY_DAYS = 30;
