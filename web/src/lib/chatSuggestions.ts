/**
 * Starter prompts for the Philip chat input (C31).
 *
 * WHY THESE EXIST. Philip's capability is invisible today: the customer faces an empty box and has
 * to guess what it can do, so most of its 18 client actions are never found by anyone.
 *
 * **Drawn from Philip's real action inventory, not invented.** `CLIENT_ACTIONS` in
 * `src/app/api/mobile-agent/route.ts` is the source of truth, and every suggestion below maps onto
 * one that actually exists: `filter_properties`, `schedule_appointment`, `show_balance`,
 * `open_ar_view`, `show_company_details`. A chip promising something Philip cannot do is worse
 * than no chip at all — it teaches the customer, on their first interaction, that the assistant is
 * unreliable.
 *
 * **Deliberately no side-effectful suggestions.** `cancel_appointment`, `escalate_inquiry` and
 * `reschedule_appointment` are all real actions and all omitted on purpose. A starter chip is what
 * someone taps while still working out what this thing does, which is the worst possible moment to
 * put a cancellation one tap away. They stay reachable by typing, where the customer has already
 * decided what they want. There is a test pinning this.
 *
 * **Each one is answered in code on both routes, with no model call** (`instant.ts`, pinned by
 * `philipRoutes.test.ts`, 2026-11-09): a chip is the first thing an exhibit visitor taps.
 *
 * **These are pasted into the input, never sent.** That was an explicit product requirement and it
 * is also what keeps the customer's own confirmation step intact.
 *
 * Mirrored in Android's `ChatbotScreen.kt` as `CHAT_SUGGESTIONS`, with **no build-time link between
 * the two** — the same arrangement as `passwordPolicy.ts`. If you change one list, change the other
 * in the same pass.
 */
export const CHAT_SUGGESTIONS = [
  'Show me available properties',
  'Book a site visit',
  "What's my balance?",
  'View a property in AR',
  'Where is your office?',
] as const;

/**
 * Verbs a starter suggestion must never contain, because the underlying action changes or destroys
 * something the customer has already committed to. Kept as a list rather than a comment so the test
 * can enforce it — a future edit that adds "Cancel my appointment" to the chips should fail, not
 * merely look questionable in review.
 */
export const FORBIDDEN_SUGGESTION_VERBS = ['cancel', 'escalate', 'reschedule', 'delete', 'submit'];
