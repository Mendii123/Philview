/**
 * Philip's facts: the always-on public facts (listings and lots, Tier 0), the data-quality layer that
 * decides what may be quoted, the listing resolver, and the customer's own records.
 *
 * Every section is tri-state — LOADED / NONE ON RECORD / COULD NOT CHECK — so a failed or skipped read
 * can never come out as "there is none" (Philip Grounded Core Plan, accuracy verdict 6).
 */
import { AMENITIES } from '@/lib/amenities';
import { PHOTO_MATCH_TOP, photoVerdict, type PhotoVerdict } from '@/lib/photoMatch';
import { listingPrice } from '@/lib/propertyPricing';
import type { PurchaseProgress } from '@/lib/purchaseProgress';
import {
  ACCOUNT_FACTS_TIMEOUT_MS,
  CACHE_FRESH_MS,
  CACHE_STALE_MS,
  FACTS_READ_TIMEOUT_MS,
  FACTS_TIMEOUT_MS,
  FOCUS_LOOKBACK_TURNS,
  PLACEHOLDER_PRICES,
} from './config';
import type {
  AppointmentRow,
  BalanceFacts,
  CatalogueProperty,
  DocumentRequestRow,
  InquiryRow,
  LotRow,
  VenueRow,
  PhilipDataSource,
  QuotationRow,
  ScheduleRow,
} from './dataSource';
import { isFollowUp, type HistoryTurn } from './retrieve';
import { philipRuntime, type CachedSection, type PhilipRuntime } from './runtime';
import { editDistance, normalizeText, wordTokens } from './text';
import { raceWithTimeout as raceWithTimeoutSafe, sleep as sleepMs } from './time';

// ── Data-quality layer (red team: production listing data still carries placeholders) ────────────

/** A stored price that is not a real, published price: missing, <= 0, or a known placeholder. */
export function isPlaceholderPrice(price: number | undefined | null): boolean {
  if (price === undefined || price === null || !Number.isFinite(price) || price <= 0) return true;
  if (PLACEHOLDER_PRICES.includes(price)) return true;
  // A run of one repeated pair of DIFFERENT digits ("69696969") is a typed placeholder, not a price.
  // A single repeated digit is left alone: PHP 8,888,888 is a plausible deliberate price.
  const digits = String(Math.round(price));
  return digits.length >= 6 && /^(\d)(?!\1)(\d)(?:\1\2)+\1?$/.test(digits);
}

/**
 * One buyer per house (Bench, 2026-10-25, `src/lib/listingAccess.ts`): a listing that is not Available
 * keeps only its name, type and status, so no price, spec, feature or location of another customer's
 * house can reach any answer, guard repair or composed sentence. The holder's own figures still come
 * from their account records.
 */
export function restrictTakenListing(p: CatalogueProperty): CatalogueProperty {
  if (isAvailableListing(p)) return p;
  return { id: p.id, name: p.name, type: p.type, status: p.status, features: [], nearbyPlaces: [], specsVerified: false };
}

export const isAvailableListing = (p: Pick<CatalogueProperty, 'status'>): boolean => p.status?.toLowerCase() === 'available';

/** A quotable listing total. Estimates carry isEstimatedListingPrice through context and composers. */
type PricedListing = Pick<CatalogueProperty, 'price' | 'type' | 'lotArea' | 'priceBasis'>;
export function publishedPrice(property: PricedListing): number | null {
  if (!isPlaceholderPrice(property.price)) return property.price as number;
  if (property.price != null && property.price > 0) return null; // Never promote a known placeholder.
  return listingPrice({ type: property.type ?? '', price: 0, lotArea: property.lotArea });
}
export const isEstimatedListingPrice = (property: PricedListing): boolean =>
  property.priceBasis === 'lot-area-estimate' || (isPlaceholderPrice(property.price) && publishedPrice(property) !== null);

// ── Section states ───────────────────────────────────────────────────────────────────────────────

export type PublicSection<T> =
  | { state: 'loaded'; data: T; asOfMs: number; stale: boolean }
  | { state: 'unavailable' };

export interface PublicFacts {
  catalogue: PublicSection<CatalogueProperty[]>;
  lots: PublicSection<LotRow[]>;
  venues: PublicSection<VenueRow[]>;
}

const sectionFrom = <T>(entry: CachedSection<T> | null, nowMs: number): PublicSection<T> => {
  if (!entry) return { state: 'unavailable' };
  const age = nowMs - entry.at;
  if (age > CACHE_STALE_MS) return { state: 'unavailable' };
  return { state: 'loaded', data: entry.data, asOfMs: entry.at, stale: age > CACHE_FRESH_MS };
};

/** A read that neither resolves nor rejects must not hold the refresh slot (see FACTS_READ_TIMEOUT_MS). */
async function bounded<T>(read: () => Promise<T>): Promise<T> {
  const result = await raceWithTimeoutSafe(read(), FACTS_READ_TIMEOUT_MS);
  if (result.ok) return result.value;
  throw result.reason === 'timeout' ? new Error(`read exceeded ${FACTS_READ_TIMEOUT_MS} ms`) : result.error;
}

async function readWithOneRetry<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await bounded(read);
  } catch (first) {
    await sleepMs(250);
    try {
      return await bounded(read);
    } catch {
      throw first;
    }
  }
}

function ensureRefresh(data: PhilipDataSource, runtime: PhilipRuntime, clock: () => number): Promise<void> {
  if (runtime.refresh) return runtime.refresh;
  const refresh = (async () => {
    const [catalogue, lots, venues] = await Promise.allSettled([
      readWithOneRetry(() => data.getCatalogue()),
      readWithOneRetry(() => data.getLots()),
      readWithOneRetry(() => data.getVenues()),
    ]);
    if (catalogue.status === 'fulfilled') runtime.catalogue = { data: catalogue.value.map(restrictTakenListing), at: clock() };
    else console.error('[PHILIP_FACTS] catalogue read failed:', catalogue.reason);
    if (lots.status === 'fulfilled') runtime.lots = { data: lots.value, at: clock() };
    else console.error('[PHILIP_FACTS] lots read failed:', lots.reason);
    if (venues.status === 'fulfilled') runtime.venues = { data: venues.value, at: clock() };
    else console.error('[PHILIP_FACTS] venues read failed:', venues.reason);
  })().finally(() => {
    runtime.refresh = null;
  });
  runtime.refresh = refresh;
  return refresh;
}

/**
 * The public facts for one turn. Served from the per-instance cache while fresh (60 s). Otherwise a
 * single shared refresh starts; a warm instance waits FACTS_TIMEOUT_MS for it and then serves the
 * stale snapshot (stamped "as of"); a COLD instance with no snapshot waits until `coldWaitUntilMs`
 * (red team: a hard 2 s cap made every first request after scale-to-zero answer "I couldn't check").
 * A late refresh still fills the cache for the next turn.
 */
export async function loadPublicFacts(
  data: PhilipDataSource,
  options: { coldWaitUntilMs: number; runtime?: PhilipRuntime; clock?: () => number }
): Promise<PublicFacts> {
  const runtime = options.runtime ?? philipRuntime;
  const clock = options.clock ?? Date.now;
  const now = clock();
  const fresh = (entry: CachedSection<unknown> | null) => entry !== null && now - entry.at <= CACHE_FRESH_MS;
  if (!(fresh(runtime.catalogue) && fresh(runtime.lots))) {
    const refresh = ensureRefresh(data, runtime, clock);
    const usable = (entry: CachedSection<unknown> | null) => entry !== null && now - entry.at <= CACHE_STALE_MS;
    const haveSnapshot = usable(runtime.catalogue) && usable(runtime.lots);
    const waitMs = haveSnapshot ? FACTS_TIMEOUT_MS : Math.max(FACTS_TIMEOUT_MS, options.coldWaitUntilMs - now);
    await raceWithTimeoutSafe(refresh, waitMs);
  }
  const at = clock();
  return {
    catalogue: sectionFrom(runtime.catalogue, at),
    lots: sectionFrom(runtime.lots, at),
    venues: sectionFrom(runtime.venues, at),
  };
}

// ── Listing resolver ─────────────────────────────────────────────────────────────────────────────

/**
 * Words that appear in several listing names or in the estate's own name, so they never identify a
 * listing on their own (red team: "magkano ang lot sa Malolos Heights?" must not resolve "Malolos
 * Home II", and "house" must not resolve every "... House").
 */
export const PROPERTY_NAME_STOP_WORDS: ReadonlySet<string> = new Set([
  'malolos', 'heights', 'estate', 'house', 'houses', 'home', 'homes', 'villa', 'villas', 'ii', 'iii', 'iv', 'le', 'la',
  'el', 'the', 'top', 'mansion', 'residence', 'residences', 'lot', 'lots', 'phase', 'model', 'unit', 'bulacan', 'and',
  'of', 'at', 'de', 'del', 'park', 'place', 'city', 'new', 'one', '2', '3',
]);

const ROMAN: Record<string, string> = { '2': 'ii', '3': 'iii', '4': 'iv', two: 'ii', three: 'iii' };

const nameTokens = (name: string) => wordTokens(name).map((t) => ROMAN[t] ?? t);

/** Amenity names are removed from the text first, so "Vista Mall" never resolves "Tierra Vista". */
const AMENITY_PHRASES = AMENITIES.map((a) => wordTokens(a.name).join(' ')).filter((p) => p.includes(' '));

function scrubAmenities(tokens: string[]): string[] {
  let text = ` ${tokens.join(' ')} `;
  for (const phrase of AMENITY_PHRASES) text = text.split(` ${phrase} `).join(' ');
  return text.trim().split(/\s+/).filter(Boolean);
}

const fuzzyEquals = (candidate: string, target: string): boolean => {
  if (candidate === target) return true;
  // Edit distance only for tokens of 5+ letters (red team): "tiera" -> "tierra", never "to" -> "top".
  if (candidate.length < 5 || target.length < 5) return false;
  const allowed = target.length >= 7 ? 2 : 1;
  return editDistance(candidate, target, allowed) <= allowed;
};

/** The catalogue listings this text names: by full name, or by a distinctive (non-stop-list) token. */
export function findPropertiesInText(text: string, catalogue: CatalogueProperty[]): CatalogueProperty[] {
  const messageTokens = scrubAmenities(nameTokens(text));
  const joined = ` ${messageTokens.join(' ')} `;
  const found: CatalogueProperty[] = [];
  for (const property of catalogue) {
    const tokens = nameTokens(property.name);
    if (tokens.length === 0) continue;
    const fullName = joined.includes(` ${tokens.join(' ')} `);
    const distinctive = tokens.filter((t) => !PROPERTY_NAME_STOP_WORDS.has(t) && t.length >= 3);
    const byToken = distinctive.some((target) => messageTokens.some((candidate) => fuzzyEquals(candidate, target)));
    if (fullName || byToken) found.push(property);
  }
  return found;
}

/**
 * The listing(s) this turn is about: named in the message; otherwise, for a follow-up ("how much is
 * it?"), the most recent turn of the last FOCUS_LOOKBACK_TURNS that named one. An explicit "this
 * house/property" refers to the known detail page before older conversation subjects.
 */
export function resolveFocusProperties(
  catalogue: CatalogueProperty[],
  message: string,
  history: HistoryTurn[] = [],
  appStatePropertyId?: string
): CatalogueProperty[] {
  const inMessage = findPropertiesInText(message, catalogue);
  if (inMessage.length > 0) return inMessage;
  const onScreen = appStatePropertyId ? catalogue.find(p => p.id === appStatePropertyId) : undefined;
  if (onScreen && /\b(?:this (?:one|house|property|listing|design)|on (?:my|the|this) screen|itong (?:bahay|property))\b/i.test(message)) return [onScreen];
  if (isFollowUp(message)) {
    for (const turn of history.slice(-FOCUS_LOOKBACK_TURNS).reverse()) {
      const named = findPropertiesInText(turn.content, catalogue);
      if (named.length > 0) return named;
    }
  }
  if (onScreen) return [onScreen];
  return [];
}

// ── The customer's own records ───────────────────────────────────────────────────────────────────

export type AccountSectionName = 'balance' | 'schedule' | 'appointments' | 'requests' | 'quotations' | 'progress';
export const ACCOUNT_SECTIONS: readonly AccountSectionName[] = ['balance', 'schedule', 'appointments', 'requests', 'quotations', 'progress'];

const FIRST_PERSON = /\b(my|mine|me|i|i'm|im|i've|ive|ko|kong|akin|aking|ako|akong|namin|amin|ang akin)\b/i;
const ACCOUNT_TOPICS: Array<{ re: RegExp; sections: AccountSectionName[] }> = [
  // "pay" and its Filipino forms are here on purpose: "How much do I still have to pay?" is the most
  // natural balance question, and this detector is the only path to the customer's records.
  { re: /\b(balance|balances|owe|owed|outstanding|pay|paying|payable|paid|payments?|remaining|due|dues|amortization|monthly|installments?|statement|bayad|bayaran|babayaran|bayarin|binayaran|nabayaran|magbayad|magbabayad|kulang|hulog|hulugan|utang|credit|reserved amount|schedule of payments?|payment schedule)\b/i, sections: ['balance', 'schedule'] },
  { re: /\b(appointments?|viewings?|visit|visits|booking|booked|book|schedule[ds]?|reschedule|cancel|tripping)\b/i, sections: ['appointments'] },
  { re: /\b(inquiry|inquiries|enquiry|request|requests|response|responses|reply|replied|ticket|document request|documents?|copy|copies)\b/i, sections: ['requests'] },
  { re: /\b(quotations?|quote|quotes|estimate)\b/i, sections: ['quotations'] },
  { re: /\b(progress|title|turnover|contract|construction|reservation|purchase|my propert(?:y|ies)|financing)\b/i, sections: ['progress'] },
  { re: /\b(account|records?)\b/i, sections: [...ACCOUNT_SECTIONS] },
];

/**
 * Which of the customer's own sections this conversation needs: first person plus an account topic,
 * in the message or (for a follow-up) the last two user turns. Account details are sent to the model
 * only then (the Privacy Policy's Philip section).
 */
export function detectAccountNeed(message: string, history: HistoryTurn[] = []): Set<AccountSectionName> {
  const needed = new Set<AccountSectionName>();
  const scan = (text: string) => {
    if (!FIRST_PERSON.test(normalizeText(text))) return;
    for (const topic of ACCOUNT_TOPICS) if (topic.re.test(text)) for (const s of topic.sections) needed.add(s);
  };
  scan(message);
  if (needed.size === 0 && isFollowUp(message)) {
    for (const turn of history.filter((t) => t.role === 'user').slice(-2)) scan(turn.content);
  }
  return needed;
}

export type AccountSection<T> =
  | { state: 'loaded'; data: T }
  | { state: 'none' }
  | { state: 'unavailable' }
  | { state: 'not-loaded' };

export interface AccountSections {
  balance: AccountSection<BalanceFacts>;
  schedule: AccountSection<ScheduleRow[]>;
  appointments: AccountSection<AppointmentRow[]>;
  requests: AccountSection<{ inquiries: InquiryRow[]; documentRequests: DocumentRequestRow[] }>;
  quotations: AccountSection<QuotationRow[]>;
  progress: AccountSection<PurchaseProgress[]>;
}

/** Who the customer is, as far as account data is concerned. */
export type AccountAccess = 'verified' | 'not-signed-in' | 'could-not-verify' | 'archived';

export interface AccountFacts {
  access: AccountAccess;
  sections: AccountSections;
}

const notLoaded = (): AccountSections => ({
  balance: { state: 'not-loaded' },
  schedule: { state: 'not-loaded' },
  appointments: { state: 'not-loaded' },
  requests: { state: 'not-loaded' },
  quotations: { state: 'not-loaded' },
  progress: { state: 'not-loaded' },
});

/**
 * Reads ONLY the sections asked for, ONLY for a verified, non-archived uid, all in parallel under one
 * cap. `uid` must be the uid `verifyIdToken` returned — never anything from the request body.
 */
export async function loadAccountFacts(
  data: PhilipDataSource,
  access: AccountAccess,
  uid: string | null,
  wanted: Set<AccountSectionName>,
  timeoutMs: number = ACCOUNT_FACTS_TIMEOUT_MS
): Promise<AccountFacts> {
  const sections = notLoaded();
  if (access !== 'verified' || !uid || wanted.size === 0) return { access, sections };

  const list = <T>(rows: T[]): AccountSection<T[]> => (rows.length ? { state: 'loaded', data: rows } : { state: 'none' });
  const jobs: Array<Promise<void>> = [];
  const run = <T>(name: AccountSectionName, read: () => Promise<AccountSection<T>>, assign: (s: AccountSection<T>) => void) => {
    if (!wanted.has(name)) return;
    assign({ state: 'unavailable' });
    jobs.push(
      raceWithTimeoutSafe(read(), timeoutMs).then((result) => {
        if (result.ok) assign(result.value);
        else console.error(`[PHILIP_FACTS] account section ${name} ${result.reason}`);
      })
    );
  };

  run<BalanceFacts>('balance', async () => {
    const balance = await data.getBalance(uid);
    return balance.source === 'none' ? { state: 'none' } : { state: 'loaded', data: balance };
  }, (s) => { sections.balance = s; });
  run<ScheduleRow[]>('schedule', async () => list(await data.getPaymentSchedules(uid)), (s) => { sections.schedule = s; });
  run<AppointmentRow[]>('appointments', async () => list((await data.getAppointments(uid)).filter((a) => !a.dismissedByClient)), (s) => { sections.appointments = s; });
  run<{ inquiries: InquiryRow[]; documentRequests: DocumentRequestRow[] }>('requests', async () => {
    const [inquiries, documentRequests] = await Promise.all([data.getInquiries(uid), data.getDocumentRequests(uid)]);
    return inquiries.length || documentRequests.length ? { state: 'loaded', data: { inquiries, documentRequests } } : { state: 'none' };
  }, (s) => { sections.requests = s; });
  run<QuotationRow[]>('quotations', async () => list(await data.getQuotations(uid)), (s) => { sections.quotations = s; });
  run<PurchaseProgress[]>('progress', async () => list(await data.getPurchaseProgress(uid)), (s) => { sections.progress = s; });

  await Promise.all(jobs);
  return { access, sections };
}

// ── The customer's photo search result (photo search v2) ─────────────────────────────────────────

export interface PhotoMatchFacts {
  verdict: PhotoVerdict;
  /** Best first, catalogue listings only (already through `restrictTakenListing`). */
  matches: Array<{ property: CatalogueProperty; score: number }>;
}

const VERDICT_RANK: Record<PhotoVerdict, number> = { none: 0, similar: 1, identified: 2 };

/**
 * The widget's `photoMatch` field, checked: only ids in the catalogue survive, at most PHOTO_MATCH_TOP,
 * and the verdict is re-derived from the scores with the shared bars, keeping the stricter of that and
 * the one sent. Listing facts are public, so a forged value misleads only the forger; this keeps it
 * from naming what does not exist. Null when the field is absent or malformed, or the catalogue could
 * not be read (an unchecked id must not become "matched nothing").
 */
export function validatePhotoMatch(raw: unknown, catalogue: PublicSection<CatalogueProperty[]>): PhotoMatchFacts | null {
  if (!raw || typeof raw !== 'object' || catalogue.state !== 'loaded') return null;
  const { verdict, matches } = raw as { verdict?: unknown; matches?: unknown };
  if (typeof verdict !== 'string' || !(verdict in VERDICT_RANK) || !Array.isArray(matches)) return null;
  const byId = new Map(catalogue.data.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const kept: PhotoMatchFacts['matches'] = [];
  for (const m of matches.slice(0, 10)) {
    const { propertyId, score } = (m ?? {}) as { propertyId?: unknown; score?: unknown };
    const property = typeof propertyId === 'string' ? byId.get(propertyId) : undefined;
    if (!property || seen.has(property.id) || typeof score !== 'number' || !Number.isFinite(score) || score < -1 || score > 1) continue;
    seen.add(property.id);
    kept.push({ property, score });
  }
  kept.sort((a, b) => b.score - a.score);
  const top = kept.slice(0, PHOTO_MATCH_TOP);
  const derived = photoVerdict(top.map((m) => m.score));
  const finalVerdict = VERDICT_RANK[derived] <= VERDICT_RANK[verdict as PhotoVerdict] ? derived : (verdict as PhotoVerdict);
  return { verdict: finalVerdict, matches: finalVerdict === 'none' ? [] : top };
}

const photoName = (p: CatalogueProperty) => (isAvailableListing(p) ? p.name : `${p.name} (status ${p.status ?? 'not recorded'})`);

/** The deterministic Fact line. The model never sees the photo, only this. */
export function formatPhotoMatchFact(match: PhotoMatchFacts): string {
  const head = "PHOTO SEARCH (the customer's uploaded photo, matched in code; you cannot see the photo):";
  if (match.verdict === 'none' || match.matches.length === 0) {
    return `${head} the photo did not match any of PMDI's listings (verdict none). Never say it shows one of our listings.`;
  }
  const [top, ...rest] = match.matches;
  const runnersUp = rest.length ? `; runner-up ${rest.map((m) => `${photoName(m.property)} (${m.score.toFixed(2)})`).join(', ')}` : '';
  if (match.verdict === 'identified') {
    return `${head} the photo matches ${photoName(top.property)} (similarity ${top.score.toFixed(2)}, verdict identified)${runnersUp}.`;
  }
  return `${head} the photo most resembles ${photoName(top.property)} (similarity ${top.score.toFixed(2)}, verdict similar)${runnersUp}. Verdict similar means it is NOT confirmed as one of PMDI's listings: say it resembles or is closest in style, never that it is that listing.`;
}
