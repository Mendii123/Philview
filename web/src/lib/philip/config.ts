/**
 * Every number Philip's grounded core runs on, in one place (Philip Grounded Core Plan, "Shared core").
 * Pinned by src/__tests__/philipConfig.test.ts, so a change here is a deliberate, reviewed change.
 *
 * SERVER-ONLY: nothing under src/lib/philip/ may be imported from a component or a 'use client'
 * module (src/__tests__/philipServerOnly.test.ts).
 */

// ── Time budget (ms) ─────────────────────────────────────────────────────────────────────────────
/**
 * Hard deadline for one turn, measured from handler entry. The web widget aborts at 45 s, and so does
 * Android (compiled into every APK, so this must stay under it). Raised from 20 s for the ZeroGPU Space
 * (2026-10-14): one call at Philip's prompt size measured ~20 s warm and ~37 s cold, and Bench put
 * answer quality before speed.
 */
export const TURN_DEADLINE_MS = 40_000;
/**
 * A freshly started instance (App Hosting runs minInstances 0) has already spent part of the client's
 * budget on the cold start, so it gets a shorter server deadline.
 */
export const COLD_TURN_DEADLINE_MS = 37_000;
/** An instance younger than this (process.uptime()) counts as freshly started. */
export const COLD_INSTANCE_UPTIME_S = 30;
/** No model call starts with less than this left on the turn deadline. */
export const MIN_MS_TO_START_CALL = 4_000;
/** Kept back from every per-call timeout so the response can still be written. */
export const DEADLINE_SAFETY_MS = 500;
/** verifyIdToken + users/{uid}. A cold instance fetches Google's certs first, so this is not 1.5 s. */
export const IDENTITY_TIMEOUT_MS = 3_000;
/** checkRateLimit fails OPEN after this (rateLimit.ts catches errors but has no timeout of its own). */
export const RATE_LIMIT_TIMEOUT_MS = 1_500;
/** How long a warm turn waits for a catalogue refresh before serving the stale snapshot instead. */
export const FACTS_TIMEOUT_MS = 2_000;
/**
 * How long, from handler entry, a turn waits for the catalogue when the instance has NO snapshot yet
 * (cold start). The red team showed a hard 2 s cap turns "What is the price of Tierra Vista?" into
 * "I couldn't check that" on every first request after scale-to-zero.
 */
export const PUBLIC_FACTS_COLD_WAIT_MS = 6_500;
/**
 * One catalogue or lots read inside the shared refresh. Without it a read that hangs (no error) holds
 * the single-flight slot, and every turn waits on the same stuck promise until the SDK gives up.
 */
export const FACTS_READ_TIMEOUT_MS = 8_000;
/** The customer's own records: read in parallel, all under this cap. */
export const ACCOUNT_FACTS_TIMEOUT_MS = 2_500;
/** One 503 from the provider is retried once, after this jitter range, if MIN_MS_TO_START_CALL remains. */
export const RETRY_503_JITTER_MS: readonly [number, number] = [300, 800];

// ── Retrieval ────────────────────────────────────────────────────────────────────────────────────
export const BM25_K1 = 1.2;
export const BM25_B = 0.75;
export const FIELD_WEIGHT_TITLE = 3;
export const FIELD_WEIGHT_ALIASES = 3;
export const FIELD_WEIGHT_BODY = 1;
/** Passages always included (there is no relevance gate: gating is what failed). */
export const TOP_K = 4;
/** Widened K when retrieval is unsure, the message is a question and no listing was named. */
export const TOP_K_WIDE = 8;
/**
 * Top BM25 score at or above which retrieval counts as "confident" (used by G1's replacement text and
 * the degraded composer). Tuned on the development split only (philipRetrieval.eval.test.ts).
 */
export const RETRIEVAL_TAU_CONF = 6;
/** Knowledge section cap. Passages are added in rank order; the first is always included. */
export const KNOWLEDGE_CHARS = 7_000;
/** One passage's cap in the Facts. Larger than the plan's 1,200 so a law entry is never cut in half. */
export const PASSAGE_CHARS = 2_000;

// ── Facts ────────────────────────────────────────────────────────────────────────────────────────
export const FACTS_CHARS = 20_000;
/** Every listing gets a full card while the catalogue has at most this many listings (production: 7). */
export const CATALOGUE_FULL_CARDS_MAX = 10;
/** Above CATALOGUE_FULL_CARDS_MAX, one compact row per listing up to this many. */
export const CATALOGUE_ROWS_MAX = 40;
/** One line per lot while there are at most this many (16 are seeded). */
export const LOTS_LIST_MAX = 40;
export const CARD_FEATURES_MAX = 12;
export const CARD_NEARBY_MAX = 5;
export const CARD_DESCRIPTION_CHARS = 400;
/** Newest-first account lists show at most this many, with "showing n of m". */
export const ACCOUNT_LIST_MAX = 5;
export const APPOINTMENTS_LIST_MAX = 8;
/** Catalogue and lots are cached per instance this long... */
export const CACHE_FRESH_MS = 60_000;
/** ...and, if Firestore then fails, the last good snapshot is served (stamped "as of") this long. */
export const CACHE_STALE_MS = 900_000;
/**
 * Prices that are placeholders in production, never real prices (red team: Summerfield Home reads
 * 69,696,969). A price <= 0 is also "not published". Philip says the price is not published instead
 * of quoting either.
 */
export const PLACEHOLDER_PRICES: readonly number[] = [69_696_969];

// ── Conversation ─────────────────────────────────────────────────────────────────────────────────
export const MESSAGE_CHARS = 2_000;
export const HISTORY_ITEM_CHARS = 1_200;
export const HISTORY_TOTAL_CHARS = 8_000;
/** Moves with Chatbot.tsx HISTORY_LIMIT and Android's ChatbotScreen.kt. */
export const HISTORY_TURNS = 20;
/** Turns searched for a listing the customer referred to ("how much is it?"). */
export const FOCUS_LOOKBACK_TURNS = 4;
export const REPLY_MAX_CHARS = 1_200;

// ── Model ────────────────────────────────────────────────────────────────────────────────────────
/** Mirrored on Android; gpt-oss reasoning tokens count against it, so it is not lowered. */
export const MAX_TOKENS = 900;
export const TEMPERATURE = 0.2;
export const TOP_P = 0.8;

/** Philippine time has no daylight saving: UTC+8 all year. */
export const MANILA_UTC_OFFSET_MINUTES = 8 * 60;

// ── Usage ────────────────────────────────────────────────────────────────────────────────────────
/**
 * Exhibit mode (Bench, 2026-11-09): one switch for a public-exhibit day, where every visitor's device
 * shares the demo client's uid. `PHILIP_EXHIBIT_MODE: "true"` in apphosting.yaml raises the burst
 * limit, the per-customer daily cap and the customers' site pool below; unset (the default) keeps
 * every value exactly as it was. Read once per server instance, so turning it on or off is a deploy.
 */
export const PHILIP_EXHIBIT_MODE = process.env.PHILIP_EXHIBIT_MODE === 'true';

/** Burst limit per caller, per route (unchanged since C25); 60 in exhibit mode. */
export const MESSAGES_PER_MINUTE = PHILIP_EXHIBIT_MODE ? 60 : 20;
/**
 * Daily cap per signed-in customer, counted across the website and the app together (one counter,
 * route "philip-daily"), resetting at midnight PHT (Bench, 2026-10-03). Protects the shared Hugging
 * Face credit: one key serves every customer, and the 2026-10-02 depletion put Philip into basic
 * mode for everyone.
 */
export const DAILY_MESSAGES_SIGNED_IN = PHILIP_EXHIBIT_MODE ? 2_000 : 200; // 50 until the mock defense: the panel shares the demo client (Bench, 2026-10-17)
/** Daily cap for a caller with no verified account, keyed by IP. */
export const DAILY_MESSAGES_GUEST = 30; // 10 until guests got the widget (2026-10-31): one IP can be a whole room, and model turns stay capped by the guest pool below
/**
 * Site-wide ceiling on turns answered BY THE MODEL in one day (PHT), 40 in all (Bench, 2026-10-11).
 * Counted only once a turn reaches the model: an instant turn (instant.ts) never spends it (2026-11-09).
 * Past it Philip still answers, from the records in basic mode, until midnight, so one busy day
 * cannot empty the month's Hugging Face credit. At about 1,000 live calls a month this lasts three
 * weeks even when it is reached every day. Raise it before a demo day.
 *
 * Two pools, because a shared one would let anonymous traffic switch the model off for customers:
 * four guest IPs at 10 messages each would have used all 40. Guests can only empty their own.
 *
 * The unit is a TURN, not a model call: a turn is one call, two when the customer's records are
 * loaded on demand, and at most three on the Android route (primary, lite retry, JSON repair).
 */
export const SITE_DAILY_MODEL_TURNS_SIGNED_IN = PHILIP_EXHIBIT_MODE ? 1_000 : 200; // 25 until the mock defense (Bench, 2026-10-17)
export const SITE_DAILY_MODEL_TURNS_GUEST = 15;
