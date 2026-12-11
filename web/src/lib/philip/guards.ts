/**
 * Deterministic checks on every model answer (Philip Grounded Core Plan, request-flow step 8, with the
 * red team's fixes folded in). They run in this order:
 *
 *   G1 vetoUninvitedEscalation  — an escalate_inquiry the customer did not invite becomes a worded offer
 *   G12 bookingInvited           — a schedule_appointment the customer did not invite is dropped
 *   G3 checkFigureGrounding     — every peso amount / percentage must be in the Facts, and a figure next
 *                                 to a listing or lot must be THAT entity's figure (attribution); a
 *                                 wrong one is REPAIRED from the record, not denied (run before G2)
 *   G2 repairFalseDenial        — "I don't have the price" for a listed, published price is replaced
 *   G2b repairStatusClaim       — "<listing> is sold" against a record that says otherwise is replaced
 *   G4 guardUnverifiedAbsence   — "you have no appointments" when they were never checked
 *   G5 guardActionClaims        — "I'll forward this..." / "Opening..." with no action attached
 *   sanitizeReplyForClients     — plain text, capped at a sentence boundary
 *
 * Every guard reads only the customer's words, the history and the Facts — never a reason the model
 * supplies — and can only make an answer more conservative. None of them ever adds an action except G10,
 * which keeps a requested question hand-off as a confirmation-gated inquiry, and a request for a person keeps its
 * escalate_inquiry (still confirmation-gated) unless G11 finds it is about another customer's house.
 */
import { appointmentSlotProblem } from '@/lib/appointmentTime';
import { isActionAnnouncement } from '@/lib/chatAnnouncements';
import { ESTATE_DEFAULT_PRICE_PER_SQM, ESTATE_PRICE_PER_SQM_HIGH } from '@/lib/lotPricing';
import {
  NO_CONFIRMED_FIGURE,
  NO_INFORMATION,
  asDepartment,
  composeCompanySummary,
  composeContactLine,
  composeOffer,
  composePassageSummary,
  composePriceLine,
  composeStatusLine,
  teamLabel,
  type Department,
} from './compose';
import { REPLY_MAX_CHARS } from './config';
import type { PhilipContext } from './context';
import type { CatalogueProperty, LotRow } from './dataSource';
import { departmentForTopic, namesSubject, routeActionsByTopic } from './department';
import { findPropertiesInText, isAvailableListing, publishedPrice } from './facts';
import { TAKEN_LISTING_NOTICE } from '@/lib/listingAccess';
import type { ChatTurn } from './history';
import {
  acceptsOffer,
  asksAvailability,
  asksOtherAmount,
  asksPrice,
  askedTriageQuestion,
  explicitHumanRequest,
  explicitInquiryRequest,
  isAffirmative,
  isQuestion,
  meetingRequested,
  mentionsLotTerms,
  mentionsSlot,
  offeredBooking,
  offeredHandOff,
  reportsProblem,
  staffDecisionRequest,
} from './intents';
import { normalizeText, splitSentences } from './text';

/** The action shape both routes share closely enough for the guards. */
export interface GuardAction {
  type: string;
  name?: string;
  target?: string;
  payload?: Record<string, unknown>;
  requiresConfirmation?: boolean;
  description?: string;
}

export interface GuardInput<A extends GuardAction> {
  reply: string;
  actions: A[];
  message: string;
  history: ChatTurn[];
  ctx: PhilipContext;
  /** The clock G8 judges a booking against; tests pin it. */
  now?: Date;
}

export interface GuardResult<A extends GuardAction> {
  reply: string;
  actions: A[];
  hits: string[];
}

const isEscalation = (a: GuardAction) => a.type === 'client' && a.name === 'escalate_inquiry';

/** The customer asked to be taken somewhere (G6 keeps navigations only then, on a question). */
export const OPEN_REQUEST = /\b(?:open|go to|take me|show me|show my|bring me|navigate|pull up|buksan|pumunta|dalhin|ipakita)\b/i;

/** G0's reply to a person request with no topic yet: find out, and try to help first. */
export const ASK_TOPIC =
  "I'm happy to help. What is your question about: a property, your payments or quotation, or a venue or event?";

/**
 * G7 (mock defense 2026-10-21): "i want to inquire" said nothing about WHAT, yet Philip filed an
 * inquiry and booked a consultation. A message that only announces a question gets a question back.
 */
const VAGUE_INQUIRY =
  /^\s*(?:hi|hello|good (?:morning|afternoon|evening)|po|ahm|uhm|um)?[\s,!.]*(?:i\s*(?:would like|'d like|want|wanna|need)\s*(?:to\s*)?(?:make\s*an?\s*)?(?:inquire|inquiry|enquire|enquiry|ask(?:\s*(?:a\s*)?question)?|(?:have\s*)?a\s*question)|i\s*have\s*(?:a\s*)?(?:question|inquiry|concern)|(?:may|meron)\s*(?:po\s*)?(?:akong\s*)?(?:tanong|itatanong)|magtatanong\s*(?:po\s*)?(?:sana|lang)?|(?:can|could|may|might|shall)\s*(?:i|we)\s*(?:please\s*)?(?:make\s*an?\s*|send\s*an?\s*)?(?:inquire|inquiry|enquire|enquiry|ask(?:\s*(?:a\s*)?question)?)|(?:pwede|puwede|pede|puede)\s*(?:po\s*)?(?:ba\s*|bang\s*)?(?:po\s*)?(?:mag-?\s*inquire|mag-?\s*inquiry|mag-?\s*tanong|magtatanong)|inquire|inquiry|question)(?:\s*(?:po|lang|sana|ako|please))*[\s.!?]*$/i;

export const ASK_WHAT_ABOUT =
  "Of course. What would you like to ask about: a property or lot, your payments or quotation, an appointment, or a venue or event?";

const isBooking = (a: GuardAction) => a.type === 'client' && a.name === 'schedule_appointment';

/** A sentence offering a booking: it goes with the booking G12 drops. */
const BOOKING_OFFER =
  /\b(?:book|booking|schedule|set up|arrange)\b[^.?!]*\b(?:appointment|consultation|viewing|meeting|visit|form)\b|\b(?:appointment|consultation)\b[^.?!]*\b(?:request|form)\b/i;

const TAKEN_SPEC_CLAIM = /\b(\d+|one|two|three|four|five|six)[- ](bed(room)?s?|bath(room)?s?|toilets?|stor(e)?ys?|floors?|car garage|parking)\b/i;

const isBookingOrHandOff = (a: GuardAction) =>
  a.type === 'client' && (a.name === 'escalate_inquiry' || a.name === 'schedule_appointment');

/**
 * G11: the house a booking or hand-off is about, when it is not Available and the customer's own
 * loaded schedules do not show them holding it (one buyer per house, `listingAccess.ts`).
 */
function takenListingInPlay(ctx: PhilipContext, message: string, actions: GuardAction[]): CatalogueProperty | null {
  const acts = actions.filter(isBookingOrHandOff);
  if (acts.length === 0) return null;
  const catalogue = ctx.publicFacts.catalogue.state === 'loaded' ? ctx.publicFacts.catalogue.data : [];
  const lower = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
  const named = acts
    .map((a) => catalogue.find((p) => p.id === a.payload?.propertyId || (lower(a.payload?.propertyName) !== '' && lower(p.name) === lower(a.payload?.propertyName))))
    .find(Boolean) ?? messageProperty(ctx, message);
  if (!named || isAvailableListing(named)) return null;
  const schedules = ctx.account.sections.schedule.state === 'loaded' ? ctx.account.sections.schedule.data : [];
  return schedules.some((row) => lower(row.propertyName) === lower(named.name)) ? null : named;
}

/** G8: a booking or reschedule Philip proposes must fit office hours, like every other booking path. */
function slotOf(a: GuardAction): { date: string; time: string } | null {
  if (a.type !== 'client' || !a.payload) return null;
  const date = a.name === 'schedule_appointment' ? a.payload.date : a.name === 'reschedule_appointment' ? a.payload.newDate : undefined;
  const time = a.name === 'schedule_appointment' ? a.payload.time : a.name === 'reschedule_appointment' ? a.payload.newTime : undefined;
  // Only a concrete slot is judged here; a relative one ("tomorrow") is checked by the client that resolves it.
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof time === 'string' && /^\d{2}:\d{2}$/.test(time)
    ? { date, time }
    : null;
}

// ── Figures ──────────────────────────────────────────────────────────────────────────────────────

export interface FigureMention {
  kind: 'money' | 'percent';
  value: number;
  raw: string;
}

const MULTIPLIERS: Record<string, number> = {
  million: 1e6, milyon: 1e6, m: 1e6, mn: 1e6, thousand: 1e3, libo: 1e3, k: 1e3, billion: 1e9, b: 1e9,
};

const NUMBER = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
const MULT = '(million|milyon|mn|thousand|libo|billion|m|k|b)\\b';
const CURRENCY_FIRST = new RegExp(`(?:₱|\\bphp|\\bp(?=\\s?\\d))\\s?${NUMBER}(?:\\s?${MULT})?`, 'gi');
const MULT_ONLY = new RegExp(`\\b${NUMBER}\\s?(million|milyon|thousand|libo|billion)\\b(?:\\s?(?:pesos?|piso))?`, 'gi');
const PESOS_AFTER = new RegExp(`\\b${NUMBER}\\s?(?:pesos?|piso)\\b`, 'gi');
const GROUPED = /\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/g;
/** "85k", "14.5M", "2mn" with no currency mark. Case-sensitive on purpose: a lower-case "5m" is metres. */
const SHORT_MULT = /\b(\d+(?:\.\d+)?)\s?(k|K|M|mn|Mn|MN)\b/g;
/** A bare run of five or more digits ("25000"): years, zip codes and small counts are shorter. */
const BARE_LONG = /\b\d{5,}(?:\.\d+)?\b/g;
const PERCENT = /(\d+(?:\.\d+)?)\s?(?:%|percent\b|porsyento\b)/gi;

/** Phone numbers, dates, times, areas, distances and references are not money (red team). */
function stripNonMoney(text: string): string {
  return text
    .replace(/(?:\+63|\b0)[\s-]?\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}\b/g, ' ') // 0917-890-1726, (02) 8706-1092, +63 917 ...
    .replace(/\(\d{2,3}\)\s?\d{3,4}-\d{4}/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
    .replace(/\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\s?(?:sq\.?\s?m\.?|sqm|m2|m²|square\s?met(?:er|re)s?|km|kilomet(?:er|re)s?|months?|years?|days?|hours?|storeys?|stories|bedrooms?|bathrooms?)\b/gi, ' ')
    .replace(/\b(?:block|blk|lot|phase|period|step|no\.?|section|sec\.?|r\.?a\.?|republic act|p\.?d\.?|presidential decree)\s?\d[\d,]*/gi, ' ');
}

const toValue = (num: string, mult?: string) => {
  const base = Number(num.replace(/,/g, ''));
  return mult ? Math.round(base * (MULTIPLIERS[mult.toLowerCase()] ?? 1) * 100) / 100 : base;
};

/** Every peso amount and percentage stated in `text`. */
export function extractFigures(text: string): FigureMention[] {
  const cleaned = stripNonMoney(text);
  const found: Array<FigureMention & { index: number }> = [];
  const taken: Array<[number, number]> = [];
  const overlaps = (start: number, end: number) => taken.some(([s, e]) => start < e && end > s);
  const take = (re: RegExp, kind: 'money' | 'percent', build: (m: RegExpExecArray) => number) => {
    for (const m of cleaned.matchAll(re)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (overlaps(start, end)) continue;
      const value = build(m as RegExpExecArray);
      if (!Number.isFinite(value)) continue;
      taken.push([start, end]);
      found.push({ kind, value, raw: m[0].trim(), index: start });
    }
  };
  take(PERCENT, 'percent', (m) => Number(m[1]));
  take(CURRENCY_FIRST, 'money', (m) => toValue(m[1], m[2]));
  take(MULT_ONLY, 'money', (m) => toValue(m[1], m[2]));
  take(PESOS_AFTER, 'money', (m) => toValue(m[1]));
  take(GROUPED, 'money', (m) => toValue(m[0]));
  take(SHORT_MULT, 'money', (m) => toValue(m[1], m[2]));
  take(BARE_LONG, 'money', (m) => toValue(m[0]));
  return found
    .filter((f) => f.kind === 'percent' || f.value >= 100 || /₱|php|peso|piso/i.test(f.raw))
    .sort((a, b) => a.index - b.index)
    .map(({ kind, value, raw }) => ({ kind, value, raw }));
}

const APPROX = /\b(?:about|around|approximately|approx\.?|roughly|nearly|almost|some|halos|mga|humigit)\b/i;

export function figureMatches(stated: number, known: number, approximate: boolean): boolean {
  if (known === 0) return stated === 0;
  const diff = Math.abs(stated - known) / Math.abs(known);
  return diff <= 0.005 || (approximate && diff <= 0.03);
}

const lotLabelRe = (lot: LotRow) =>
  new RegExp(`\\b(?:block|blk)\\.?\\s?${lot.block ?? 'x'}\\b[^.]{0,12}\\blot\\s?${lot.number.replace(/[^\w-]/g, '')}\\b`, 'i');

/** Figures in the Facts lines that mention `needle` (a listing name or a lot label). */
function figuresOnLines(factsText: string, test: (line: string) => boolean): number[] {
  return factsText
    .split('\n')
    .filter(test)
    .flatMap((line) => extractFigures(line).map((f) => f.value));
}

interface GroundingTables {
  global: FigureMention[];
  /** Money figures in the customer's own LOADED records (balance, schedule, quotations). */
  account: number[];
  forProperty: (p: CatalogueProperty) => number[];
  forLot: (l: LotRow) => number[];
  lots: LotRow[];
  catalogue: CatalogueProperty[];
}

function groundingTables(ctx: PhilipContext): GroundingTables {
  const catalogue = ctx.publicFacts.catalogue.state === 'loaded' ? ctx.publicFacts.catalogue.data : [];
  const lots = ctx.publicFacts.lots.state === 'loaded' ? ctx.publicFacts.lots.data : [];
  // A line quoting the customer's own inquiry is customer-authored: its figures ground nothing.
  const lines = ctx.text.split('\n').filter((line) => !CUSTOMER_AUTHORED_LINE.test(line));
  const global = extractFigures(lines.join('\n'));
  const accountAt = lines.findIndex((line) => line.startsWith(ACCOUNT_HEADER));
  const account =
    accountAt === -1 ? [] : extractFigures(lines.slice(accountAt).join('\n')).filter((f) => f.kind === 'money').map((f) => f.value);
  return {
    global,
    account,
    catalogue,
    lots,
    forProperty: (p) => {
      const lower = p.name.toLowerCase();
      const price = publishedPrice(p);
      return [...(price === null ? [] : [price]), ...figuresOnLines(ctx.text, (line) => line.toLowerCase().includes(lower))];
    },
    forLot: (l) => [ESTATE_DEFAULT_PRICE_PER_SQM, ESTATE_PRICE_PER_SQM_HIGH, ...figuresOnLines(ctx.text, (line) => lotLabelRe(l).test(line))],
  };
}

/** The inquiry rows of the account block: `  - 2026-09-30: about <property>, "<the customer's words>", ...`. */
const CUSTOMER_AUTHORED_LINE = /^\s+- \d{4}-\d{2}-\d{2}: about .*, "/;
const ACCOUNT_HEADER = "CUSTOMER'S OWN RECORDS";

/** A customer figure may be repeated only when the reply attributes it to them or rejects it. */
const QUOTES_CUSTOMER = /\b(?:your|you mentioned|you said|you asked|you're asking|you are asking|you quoted)\b|\b(?:not|isn't|is not|aren't|cannot|can't|won't|don't|unable)\b/i;
/**
 * In a sentence that names a listing or a lot, "your" is not enough: "Yes, Tierra Vista is PHP
 * 1,000,000, well within your budget" would confirm a price the customer made up. There the customer's
 * figure may appear only when the sentence rejects it, or also states the listing's real figure (a
 * comparison: "listed at PHP 14,500,000, above your PHP 5,000,000 budget").
 */
const REJECTS = /\b(?:not|isn't|is not|aren't|are not|rather than|instead of|cannot|can't|doesn't|does not|don't|do not|unable)\b/i;
/** A sentence about the customer's own money, where a figure from their own records is theirs to hear. */
const ABOUT_THE_ACCOUNT = /\b(?:your|balance|due|owe|owed|paid|payments?|amortization|monthly|quotations?|quote|down ?payment|loan|schedule|reserved|credit)\b/i;
const STATES_A_PRICE = /\b(?:listed at|priced at|price|costs?|sells? for|selling for|is (?:₱|php)|for (?:₱|php)|nagkakahalaga|presyo)\b/i;

/**
 * G3. Repairs (never denies) a figure next to a named listing or lot from that entity's record;
 * replaces any other figure that is not in the Facts with NO_CONFIRMED_FIGURE.
 */
export function checkFigureGrounding(
  reply: string,
  ctx: PhilipContext,
  userTexts: string[],
  message = ''
): { reply: string; hits: string[] } {
  const tables = groundingTables(ctx);
  const userFigures = userTexts.flatMap((t) => extractFigures(t));
  // "how much is it?" about the one listing in focus: a sentence that states a price without naming
  // any listing is held to THAT listing's figures, not to every price in the Facts.
  const focusPrice =
    ctx.focus.length === 1 && asksPrice(message) && !asksOtherAmount(message) && !mentionsLotTerms(message) ? ctx.focus[0] : null;
  const hits: string[] = [];
  const out: string[] = [];
  // After a sentence whose figures all held, a later sentence with an ungrounded figure (an example or
  // an elaboration) is dropped instead of becoming NO_CONFIRMED_FIGURE (QA 2026-10-05: "The rate is
  // PHP 34,000 per square meter. I don't have a confirmed figure for that." after a computed example
  // total). A LEADING ungrounded figure is usually the answer itself, so it still gets the notice.
  let groundedFigureKept = false;
  for (const sentence of splitSentences(reply)) {
    const figures = extractFigures(sentence);
    if (figures.length === 0) {
      out.push(sentence);
      continue;
    }
    const approximate = APPROX.test(sentence);
    const named = findPropertiesInText(sentence, tables.catalogue);
    const lots = tables.lots.filter((l) => lotLabelRe(l).test(sentence));
    const byFocus =
      named.length === 0 && lots.length === 0 && focusPrice !== null && STATES_A_PRICE.test(sentence);
    const properties = byFocus && focusPrice ? [focusPrice] : named;
    const attributed = properties.length > 0 || lots.length > 0;
    const entityFigures = [...properties.flatMap(tables.forProperty), ...lots.flatMap(tables.forLot)];
    // The customer's own balance or quotation is theirs whichever listing the sentence names: "Your
    // total due for Tierra Vista is PHP 1,200,000" must not be "repaired" into the listing price.
    const allowedHere = attributed
      ? [...entityFigures, ...(ABOUT_THE_ACCOUNT.test(sentence) ? tables.account : [])]
      : tables.global.filter((f) => f.kind === 'money').map((f) => f.value);
    const statesEntityFigure = figures.some(
      (f) => f.kind === 'money' && entityFigures.some((known) => figureMatches(f.value, known, approximate))
    );
    const percentsHere = tables.global.filter((f) => f.kind === 'percent').map((f) => f.value);

    const bad = figures.filter((f) => {
      const pool = f.kind === 'percent' ? percentsHere : allowedHere;
      if (pool.some((known) => figureMatches(f.value, known, approximate))) return false;
      const fromCustomer = userFigures.some((u) => u.kind === f.kind && figureMatches(f.value, u.value, false));
      if (!fromCustomer) return true;
      if (attributed) return !(REJECTS.test(sentence) || statesEntityFigure);
      // With no listing named, restating a figure the customer REPORTED ("the 5,000 peso charge") is
      // not a claim, when they are reporting a problem; a percentage or a demand never qualifies.
      return !(QUOTES_CUSTOMER.test(sentence) || (f.kind === 'money' && reportsProblem(message)));
    });
    if (bad.length === 0) {
      groundedFigureKept = true;
      out.push(sentence);
      continue;
    }
    hits.push(attributed ? 'G3-attribution' : 'G3-ungrounded');
    // A price line replaces only a sentence that stated a price; anything else just loses its figure.
    if (properties.length === 1 && (byFocus || STATES_A_PRICE.test(sentence))) {
      out.push(composePriceLine(properties[0], ctx.staleStamp));
    } else if (!groundedFigureKept) {
      out.push(NO_CONFIRMED_FIGURE);
    }
  }
  // Untouched replies keep their own line breaks; only a repaired reply is re-joined.
  return { reply: hits.length ? dedupeSentences(out).join(' ') : reply, hits };
}

function dedupeSentences(sentences: string[]): string[] {
  const seen = new Set<string>();
  return sentences.filter((s) => {
    const key = normalizeText(s).replace(/\s+/g, ' ').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ── G2: false denial of a listed price or status ─────────────────────────────────────────────────

const DENIAL =
  /(?:don'?t|do not|doesn'?t|does not) (?:currently )?have (?:the |that |this |any |a )?(?:price|pricing|information|details|data|status|record|figure)|no (?:price|pricing|information|details|data|record)s? (?:on|for|about|available)|(?:unable|not able) to (?:find|locate|see|confirm|check)|(?:couldn'?t|could not|can'?t|cannot) (?:find|locate|see|check|confirm)|not (?:listed|available) (?:in|on) (?:our|the|my)|isn'?t (?:listed|in our)|wala akong|i don'?t have that information/i;

/** The listing this message is about: named in it, else the single focus listing. */
function messageProperty(ctx: PhilipContext, message: string): CatalogueProperty | null {
  const catalogue = ctx.publicFacts.catalogue.state === 'loaded' ? ctx.publicFacts.catalogue.data : [];
  const named = findPropertiesInText(message, catalogue);
  if (named.length === 1) return named[0];
  if (named.length === 0 && ctx.focus.length === 1) return ctx.focus[0];
  return null;
}

export function repairFalseDenial(reply: string, message: string, ctx: PhilipContext): { reply: string; hit: boolean } {
  if (ctx.sections.catalogue !== 'LOADED' || mentionsLotTerms(message)) return { reply, hit: false };
  const property = messageProperty(ctx, message);
  if (!property || !DENIAL.test(reply)) return { reply, hit: false };
  const price = publishedPrice(property);
  if (asksPrice(message)) {
    // "How much is the reservation fee for Tierra Vista?" asks a price and names a listing, but an
    // honest "PMDI has not published that" is the right answer: never replace it with the house price.
    if (asksOtherAmount(message)) return { reply, hit: false };
    // Never "repair" towards a placeholder: an unpublished price is honestly unknown (red team).
    if (price === null) return { reply, hit: false };
    if (extractFigures(reply).some((f) => f.kind === 'money' && figureMatches(f.value, price, false))) return { reply, hit: false };
    return { reply: composePriceLine(property, ctx.staleStamp), hit: true };
  }
  if (asksAvailability(message) && property.status) {
    if (normalizeText(reply).includes(property.status.toLowerCase())) return { reply, hit: false };
    return { reply: composeStatusLine(property, ctx.staleStamp), hit: true };
  }
  return { reply, hit: false };
}

// ── G2b: a stated availability that contradicts the record ───────────────────────────────────────

const STATUS_WORDS = ['available', 'reserved', 'sold'] as const;
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * "Tierra Vista is already sold." while the record says Available (or the reverse) is a fabricated
 * availability. Only a sentence that names exactly ONE listing and says "<name> is/remains/has been
 * ... <status>" with a status other than the recorded one is replaced, by the recorded status.
 */
export function repairStatusClaim(reply: string, ctx: PhilipContext): { reply: string; hit: boolean } {
  if (ctx.sections.catalogue !== 'LOADED' || ctx.publicFacts.catalogue.state !== 'loaded') return { reply, hit: false };
  const catalogue = ctx.publicFacts.catalogue.data;
  let hit = false;
  const out = splitSentences(reply).map((sentence) => {
    const named = findPropertiesInText(sentence, catalogue);
    if (named.length !== 1) return sentence;
    const recorded = named[0].status?.toLowerCase();
    if (!recorded || !STATUS_WORDS.some((w) => w === recorded)) return sentence;
    const claim = new RegExp(
      `${escapeRe(named[0].name)}\\b[^.;:?!]{0,40}?\\b(?:is|are|was|has been|have been|remains|still|already|currently|now)\\b[^.;:?!]{0,24}?\\b(available|reserved|sold)\\b`,
      'i'
    ).exec(sentence);
    if (!claim || normalizeText(sentence).includes(recorded)) return sentence;
    hit = true;
    return composeStatusLine(named[0], ctx.staleStamp);
  });
  return { reply: hit ? dedupeSentences(out).join(' ') : reply, hit };
}

// ── G13: a photo that only resembles a listing is never called that listing ─────────────────────

const PHOTO_WORD = /\b(?:photos?|pictures?|images?|pics?|snapshot|larawan|litrato)\b/i;
const PHOTO_IDENTITY = /\b(?:is|shows|matches|depicts|looks like|appears to be)\b/i;
const PHOTO_HEDGE =
  /\b(?:resembl\w*|similar|closest|style|not (?:a |an )?(?:confirmed|exact|certain)|isn't (?:a |an )?(?:confirmed|exact)|could(?:n't)?|might|may|possibly|perhaps|not sure|no exact|unconfirmed)\b/i;

/** The sentence to say instead, composed from the checked result. */
export function composePhotoMatchCaution(match: NonNullable<PhilipContext['photoMatch']>): string {
  const top = match.matches[0]?.property;
  return match.verdict === 'similar' && top
    ? `Your photo isn't a confirmed match to one of our listings; it most resembles ${top.name}.`
    : "I couldn't match your photo to one of our listings.";
}

/**
 * Photo search v2: below the identified bar the Facts say "resembles", and a sentence asserting the
 * photo IS a listing ("Your photo shows Villa Hasen", "That's Tierra Vista") is replaced by the composed
 * caution. A hedged sentence ("resembles", "closest in style", "might be") is left alone.
 */
export function guardPhotoIdentity(reply: string, ctx: PhilipContext): { reply: string; hit: boolean } {
  const match = ctx.photoMatch;
  if (!match || match.verdict === 'identified' || ctx.publicFacts.catalogue.state !== 'loaded') return { reply, hit: false };
  const catalogue = ctx.publicFacts.catalogue.data;
  let hit = false;
  const out = splitSentences(reply).map((sentence) => {
    const named = findPropertiesInText(sentence, catalogue);
    if (named.length === 0 || PHOTO_HEDGE.test(sentence)) return sentence;
    const direct = named.some((p) =>
      new RegExp(`\\b(?:this|that|it)(?:\\s+(?:house|property|home|one))?\\s*(?:is|'s|looks like|appears to be)\\s+(?:(?:definitely|indeed|actually|exactly|clearly)\\s+)?(?:the\\s+)?${escapeRe(p.name)}`, 'i').test(sentence)
    );
    if (!direct && !(PHOTO_WORD.test(sentence) && PHOTO_IDENTITY.test(sentence))) return sentence;
    hit = true;
    return composePhotoMatchCaution(match);
  });
  return { reply: hit ? dedupeSentences(out).join(' ') : reply, hit };
}

// ── G1: escalation the customer did not invite ───────────────────────────────────────────────────

/**
 * A promise to hand the matter to STAFF. The staff object is required: "I can send that appointment
 * request for you" and "I'll send you the details: ..." are not hand-offs (review 2026-10-02: the
 * booking reply was being replaced by an offer to the broker team while the booking action was attached).
 */
const ESCALATION_PROMISE =
  /\b(?:i'?ll|i will|i'm going to|i am going to|let me|i can|i'?ve|i have|we'?ll|we will)\s+(?:also\s+)?(?:forward|pass|send|connect|refer|escalate|relay|share|forwarded|passed|sent|connected|referred|escalated|have (?:a|an|our|someone))\b[^.?!]*?\b(?:team|brokers?|accountants?|accounting|marketing|staff|someone|somebody|agents?|representative|coordinator|person|them|reach out|contact you|call you|get back to you)\b[^.?!]*|\b(?:ipapasa|ipaparating|ikokonek|ipapaalam) ko\b[^.?!]*/i;

/**
 * The same promise in the passive or the third person: "Your question has been forwarded to our
 * broker team", "Our broker team will get back to you", "I'm forwarding this to accounting". With no
 * escalate_inquiry attached, nothing was sent and nobody will call.
 */
const HANDOFF_CLAIM =
  /\b(?:has|have) been (?:forwarded|sent|passed|escalated|referred|relayed)\b[^.?!]*\b(?:team|brokers?|accountants?|accounting|marketing|staff|agents?)\b|\b(?:team|brokers?|accountants?|agents?|representative|coordinator|someone|somebody|staff)\b[^.?!]{0,24}\bwill (?:contact|reach out|call|get back|follow up|be in touch|email|text|message)\b|\bi'?m (?:forwarding|connecting|sending|passing|escalating|referring)\b[^.?!]*\b(?:team|brokers?|accountants?|accounting|marketing|staff|agents?|someone|them)\b/i;

const promisesHandOff = (sentence: string) => ESCALATION_PROMISE.test(sentence) || HANDOFF_CLAIM.test(sentence);

/** The customer invited an escalation: asked for a person, accepted an offer, or answered triage. */
export function escalationInvited(message: string, history: ChatTurn[]): boolean {
  if (explicitHumanRequest(message) || staffDecisionRequest(message) || explicitInquiryRequest(message)) return true;
  const previous = [...history].reverse().find((t) => t.role === 'assistant');
  // Includes a question-shaped acceptance ("Pwede po.", "Can you do that?"): the veto must never
  // answer an accepted offer with the same offer again.
  if (previous && offeredHandOff(previous.content) && acceptsOffer(message)) return true;
  if (previous && askedTriageQuestion(previous.content)) return true;
  return false;
}

/**
 * A booking requires a meeting request or an affirmative/slot answer to an actual booking offer.
 * Asking for staff or accepting a question hand-off invites an inquiry, not an appointment.
 */
export function bookingInvited(message: string, history: ChatTurn[]): boolean {
  if (meetingRequested(message)) return true;
  const previous = [...history].reverse().find((t) => t.role === 'assistant');
  return Boolean(previous && offeredBooking(previous.content) && !offeredHandOff(previous.content)
    && (acceptsOffer(message) || (mentionsSlot(message) && history.some(t => t.role === 'user' && meetingRequested(t.content)))));
}

export function vetoUninvitedEscalation<A extends GuardAction>(
  input: GuardInput<A>
): { reply: string; actions: A[]; hit: boolean } {
  const escalations = input.actions.filter(isEscalation);
  if (escalations.length === 0) return { reply: input.reply, actions: input.actions, hit: false };
  if (!isQuestion(input.message) || escalationInvited(input.message, input.history)) {
    return { reply: input.reply, actions: input.actions, hit: false };
  }
  const department: Department = asDepartment(escalations[0].payload?.department);
  const actions = input.actions.filter((a) => !isEscalation(a));
  const kept = splitSentences(input.reply).filter((s) => !promisesHandOff(s) && !/\?\s*$/.test(s) && !/\(yes\/no\)/i.test(s));
  const substantive = kept.join(' ').trim();
  let body: string;
  if (substantive.length > 40 && !/^i don'?t have that information/i.test(substantive)) {
    body = substantive;
  } else {
    // Compose from the Facts when they answer it (red team: never "I don't have" for a Tier-0 question).
    const property = input.ctx.sections.catalogue === 'LOADED' ? messageProperty(input.ctx, input.message) : null;
    // A listing's price or status line only answers a question about that price or status.
    const listingLine = !property || asksOtherAmount(input.message)
      ? null
      : asksPrice(input.message)
        ? composePriceLine(property, input.ctx.staleStamp)
        : asksAvailability(input.message)
          ? composeStatusLine(property, input.ctx.staleStamp)
          : null;
    if (input.ctx.companyIntent) body = composeCompanySummary();
    else if (listingLine) body = listingLine;
    else if (input.ctx.retrieval.confident && input.ctx.retrieval.top && input.ctx.retrieval.top.authority !== 'not-published') {
      body = composePassageSummary(input.ctx.retrieval.top);
    } else body = `${NO_INFORMATION} ${composeContactLine()}`;
  }
  return { reply: `${body} ${composeOffer(department)}`.trim(), actions, hit: true };
}

// ── G4: "you have no ..." when the records were never checked ────────────────────────────────────

const ABSENCE_TOPICS: Array<{ re: RegExp; section: keyof PhilipContext['sections']['account']; noun: string }> = [
  { re: /appointments?|viewings?|bookings?|schedule[ds]? (?:visit|viewing)/i, section: 'appointments', noun: 'appointments' },
  { re: /quotations?|quotes?/i, section: 'quotations', noun: 'quotations' },
  { re: /inquir(?:y|ies)|requests?|responses?|document requests?/i, section: 'requests', noun: 'inquiries and requests' },
  { re: /payment schedule|schedule of payments|amortization schedule/i, section: 'schedule', noun: 'payment schedule' },
  { re: /balance|payments?|dues?|outstanding|amount owed/i, section: 'balance', noun: 'balance' },
  { re: /purchase progress|progress|purchases?/i, section: 'progress', noun: 'purchase progress' },
];

/**
 * A claim that the CUSTOMER has none of something. It must be about the customer's own records: a
 * bare "there is no ..." is not one ("Philview takes no online payments; there is no checkout" was
 * being rewritten into "I couldn't check your balance", review 2026-10-02).
 */
const ABSENCE =
  /\byou (?:currently )?(?:have|don'?t have|do not have|haven'?t got) (?:no|not any|any)\b|\bthere (?:are|is) no (?:upcoming |pending |current )?[a-z ]{0,24}\b(?:for you|on your account|in your account|under your (?:name|account)|on file|on record)\b|\bno (?:upcoming |pending |current )?[a-z ]{0,20}(?:on file|on record|in your account|under your (?:name|account))\b|\bwala (?:kang|pa kayong|kayong|po kayong)\b|\byou haven'?t (?:booked|scheduled|made|received|sent)\b/i;

const SCREEN_FOR: Record<string, string> = {
  appointments: 'the Appointments page',
  quotations: 'the Quotations section of your Balance page',
  requests: 'the My Inquiries and My Documents pages',
  schedule: 'your Balance page',
  balance: 'your Balance page',
  progress: 'your My Properties page',
};

export function guardUnverifiedAbsence(reply: string, ctx: PhilipContext): { reply: string; hit: boolean } {
  let hit = false;
  const out = splitSentences(reply).map((sentence) => {
    if (!ABSENCE.test(sentence)) return sentence;
    const topic = ABSENCE_TOPICS.find((t) => t.re.test(sentence));
    if (!topic) return sentence;
    const state = ctx.sections.account[topic.section];
    if (state === 'LOADED' || state === 'NONE ON RECORD') return sentence;
    hit = true;
    return `I couldn't check your ${topic.noun} just now; you can see them on ${SCREEN_FOR[topic.section]}.`;
  });
  return { reply: hit ? dedupeSentences(out).join(' ') : reply, hit };
}

// ── G5: a promised action with no action attached ────────────────────────────────────────────────

const NAVIGATION_PROMISE =
  /^(?:sure[,!.]?\s+)?(?:opening|taking you to|navigating to|redirecting you|bringing up|pulling up)\b|\b(?:i'?ll|i will|let me|i'm going to)\s+(?:open|take you|bring up|pull up|navigate|redirect|show you the (?:page|screen|form))\b|\bi can open\b/i;
const BOOKING_PROMISE =
  /\b(?:i'?ll|i will|let me|i'm going to|i'?ve|i have)\s+(?:book|schedule|cancel|reschedule|submit|send (?:the|your|an|that) (?:appointment|booking|request)|booked|scheduled|cancelled|canceled|rescheduled|submitted)\b/i;

/**
 * A promise to file or prepare something for the customer (2026-10-04 live: "I'll request a photocopy
 * of your Statement of Account for you. The accounting team will prepare it and let you know"), which
 * Philip has no action for. Document copies are requested by the customer on My Documents.
 */
const REQUEST_PROMISE =
  /\b(?:i'?ll|i will|let me|i'm going to|i am going to|i'?ve|i have)\s+(?:request|requested|file|filed|submit|submitted|arrange|arranged|process|processed|prepare|prepared|order|ordered|put in)\b|\b(?:team|staff|accounting|accountants?|brokers?)\b[^.?!]{0,24}\bwill (?:prepare|process|deliver|send (?:it|you)|let you know|notify you)\b/i;
const DOCUMENTS_POINTER = 'You can request a copy yourself from the My Documents page ("Request a Document Copy"), and follow its status there.';

export function guardActionClaims<A extends GuardAction>(reply: string, actions: A[]): { reply: string; hit: boolean } {
  const hasEscalation = actions.some(isEscalation);
  const hasOther = actions.some((a) => !isEscalation(a));
  let hit = false;
  const out: string[] = [];
  for (const sentence of splitSentences(reply)) {
    if (actions.length === 0 && REQUEST_PROMISE.test(sentence) && !/\?\s*$/.test(sentence)) {
      hit = true;
      if (/photocop|cop(?:y|ies)|document|statement|receipt|certificate|contract|deed/i.test(sentence)) out.push(DOCUMENTS_POINTER);
      continue;
    }
    if (!hasEscalation && promisesHandOff(sentence) && !/\?\s*$/.test(sentence)) {
      hit = true;
      // A sentence naming more than one team ("a broker, accountant, or marketing coordinator") picks none.
      const teams = [/account|payment|balance|quotation/i, /marketing|venue|event/i, /broker|agent|sales/i].filter((re) => re.test(sentence)).length;
      const dept: Department = teams > 1 ? 'broker' : /account|payment|balance|quotation/i.test(sentence) ? 'accountant' : /marketing|venue|event/i.test(sentence) ? 'marketing' : 'broker';
      out.push(composeOffer(dept));
      continue;
    }
    if (!hasOther && (NAVIGATION_PROMISE.test(sentence) || BOOKING_PROMISE.test(sentence))) {
      hit = true;
      // "I can't view images here, but I can open Image Search for you": only the promise goes.
      const before = clauseBeforePromise(sentence);
      if (before) out.push(before);
      continue;
    }
    out.push(sentence);
  }
  if (!hit) return { reply, hit };
  const text = dedupeSentences(out).join(' ').trim();
  return { reply: text || EMPTY_REPLY_FALLBACK, hit };
}

/** What a reply becomes when the guards leave nothing of it. applyPhilipGuards replaces it with an answer. */
export const EMPTY_REPLY_FALLBACK = 'What would you like to know?';

/** The clauses of a sentence before its action promise, as a sentence of their own, or null. */
function clauseBeforePromise(sentence: string): string | null {
  const parts = sentence.split(/\s*(?:,|;|\s[-\u2013\u2014]\s)\s*(?:but|and|so)?\s*/i);
  const kept: string[] = [];
  for (const part of parts) {
    if (NAVIGATION_PROMISE.test(part) || BOOKING_PROMISE.test(part)) break;
    kept.push(part);
  }
  if (kept.length === 0 || kept.length === parts.length) return null;
  const text = kept.join(', ').replace(/[\s,;:.]+$/, '');
  return text.length >= 12 ? `${text}.` : null;
}

/** "image_search" -> "Image Search": the page a dropped navigation pointed at, for a worded offer. */
function pageLabel(target: string): string {
  return target
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const SENDS_PHILIP_A_PHOTO = /\b(?:send|upload|attach|share|give)\b[^.?!]{0,30}\b(?:image|photo|picture|pic|litrato|larawan)\b/i;

/**
 * Team QA 2026-10-27 (Nes): "can't I send you an image so you can image search for me?" got "What
 * would you like to know?". G6 dropped the navigation (the message is a question) and G5 then dropped
 * "Opening image search now.", leaving nothing. A reply the guards emptied is answered from what is
 * known instead: the best-matching passage when retrieval is confident, a worded offer to open the
 * page whose navigation was dropped (a "yes" then navigates: it is not a question, so G6 keeps it),
 * else "I don't have that information here" with the usual offer. Never an action.
 */
function answerForEmptiedReply<A extends GuardAction>(input: GuardInput<A>, droppedNavigation: A | undefined, userNewestFirst: string[]): string {
  const parts: string[] = [];
  if (SENDS_PHILIP_A_PHOTO.test(input.message)) parts.push("I can't receive photos in this chat.");
  const top = input.ctx.retrieval.confident ? input.ctx.retrieval.top : null;
  if (top) parts.push(composePassageSummary(top, 200));
  if (droppedNavigation?.target) parts.push(`Would you like me to open ${pageLabel(droppedNavigation.target)} for you?`);
  if (!top && !droppedNavigation?.target) {
    parts.push(NO_INFORMATION, composeOffer(departmentForTopic(userNewestFirst) ?? 'broker'));
  }
  return parts.join(' ');
}

// ── Sanitizer ────────────────────────────────────────────────────────────────────────────────────

/** Plain text for both clients, capped at a sentence boundary, never a screen announcement. */
const APP_INTERNALS = /\bnav(?:igation)? targets?\b|\bcapabilit(?:y|ies)\b|\bpayloads?\b|\bappointmentId\b/i;

export function sanitizeReplyForClients(reply: string, hasActions: boolean): string {
  let text = reply
    .replace(/\r\n/g, '\n')
    // The model writes phone numbers with non-breaking and typographic hyphens, which a customer
    // cannot dial by tapping and a search cannot find.
    .replace(/[‐-―]/g, '-')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,!?])/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((?:https?:\/\/)?([^)]+)\)/g, '$1 ($2)')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[*•]\s+/gm, '- ')
    .replace(/proceed with:\s*/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // App internals are never the customer's words (live 2026-10-05: "It's not a separate navigation
  // target"). Only the offending sentence goes; nothing is touched when none matches.
  if (APP_INTERNALS.test(text)) {
    const kept = splitSentences(text).filter((s) => !APP_INTERNALS.test(s));
    if (kept.length) text = kept.join(' ');
  }
  if (!hasActions) {
    // Both clients hide these lines from history, and with no action they announce nothing real.
    const all = splitSentences(text);
    const kept = all.filter((s) => !/^taking you to\b/i.test(s) && !isActionAnnouncement(s));
    if (kept.length !== all.length) text = kept.join(' ');
  }
  if (text.length > REPLY_MAX_CHARS) {
    const sentences = splitSentences(text);
    const kept: string[] = [];
    let used = 0;
    for (const s of sentences) {
      if (kept.length > 0 && used + s.length + 1 > REPLY_MAX_CHARS) break;
      kept.push(s);
      used += s.length + 1;
    }
    text = kept.join(' ').slice(0, REPLY_MAX_CHARS);
  }
  return text || EMPTY_REPLY_FALLBACK;
}

// ── All of them, in order ────────────────────────────────────────────────────────────────────────

export function applyPhilipGuards<A extends GuardAction>(input: GuardInput<A>): GuardResult<A> {
  const hits: string[] = [];
  const userTexts = [...input.history.filter((t) => t.role === 'user').map((t) => t.content), input.message];
  const userNewestFirst = [...userTexts].reverse();

  // G0: code picks the team (department.ts), and a bare "I want to talk to someone" is not forwarded
  // until Philip knows what it is about (Bench, 2026-10-04: the agent guides first, to offload staff).
  const routed = routeActionsByTopic(input.actions, userNewestFirst);
  if (routed.some((a, i) => a !== input.actions[i] && JSON.stringify(a) !== JSON.stringify(input.actions[i]))) hits.push('G0-route');
  if (routed.some(isEscalation) && explicitHumanRequest(input.message) && departmentForTopic(userNewestFirst) === null) {
    hits.push('G0-ask-topic');
    return { reply: ASK_TOPIC, actions: routed.filter((a) => !isEscalation(a)), hits };
  }

  // G7: "I want to inquire" alone is answered with a question, never with an inquiry or a booking.
  if (VAGUE_INQUIRY.test(input.message) && departmentForTopic([input.message]) === null) {
    hits.push('G7-vague');
    return { reply: ASK_WHAT_ABOUT, actions: routed.filter((a) => !isBookingOrHandOff(a)), hits };
  }

  // G11 (one buyer per house, Bench 2026-10-25): no booking or inquiry about another customer's house.
  if (takenListingInPlay(input.ctx, input.message, routed)) {
    hits.push('G11-taken');
    return { reply: TAKEN_LISTING_NOTICE, actions: routed.filter((a) => !isBookingOrHandOff(a)), hits };
  }
  // G11-spec: a taken house's specs are stripped from the Facts (restrictTakenListing), so a bed/bath/storey
  // count for it can only be the model guessing from the other listings (live eval G029, 2026-11-19).
  const asked = messageProperty(input.ctx, input.message);
  if (asked && !isAvailableListing(asked) && TAKEN_SPEC_CLAIM.test(input.reply)) {
    hits.push('G11-spec');
    return { reply: TAKEN_LISTING_NOTICE, actions: routed.filter((a) => !isBookingOrHandOff(a)), hits };
  }

  // G10: requesting an inquiry or accepting a question hand-off never authorises a consultation
  // booking. An accepted offer still needs its inquiry even when the model omits the action.
  // A listing named by name ("about Villa Hasen") is a property question: the broker's.
  const previousAssistant = [...input.history].reverse().find(t => t.role === 'assistant');
  const acceptedHandOff = Boolean(previousAssistant && offeredHandOff(previousAssistant.content) && acceptsOffer(input.message));
  const inquiryRequested = !bookingInvited(input.message, input.history)
    && (explicitInquiryRequest(input.message) || escalationInvited(input.message, input.history));
  const inquiryDepartment = inquiryRequested
    ? departmentForTopic(userNewestFirst)
      // Accepting a specifically named team's hand-off keeps that destination when the question
      // itself has no recognised topic word; it still does not accept an appointment.
      ?? (acceptedHandOff && previousAssistant ? departmentForTopic([previousAssistant.content]) : null)
      ?? (messageProperty(input.ctx, input.message) ? 'broker' : null)
    : null;
  // A person asked for WITH a topic is not asked the topic again (live eval G101, 2026-11-19); G11 still
  // keeps a taken house out of it.
  const personWithTopic = explicitHumanRequest(input.message) && (namesSubject(input.message) || Boolean(asked))
    && !routed.some(isEscalation) && !(asked && !isAvailableListing(asked));
  if (inquiryDepartment && (routed.some(isBooking) || acceptedHandOff || personWithTopic)) {
    hits.push('G10-inquiry');
    const existing = routed.find(isEscalation);
    const handOff = (existing ?? {
      type: 'client',
      name: 'escalate_inquiry',
      payload: {},
      requiresConfirmation: true,
    }) as A;
    const question = acceptedHandOff
      ? userNewestFirst.slice(1).find(text => !isAffirmative(text) || isQuestion(text)) ?? input.message
      : String(existing?.payload?.message ?? input.message);
    const confirmedHandOff = { ...handOff, payload: { ...handOff.payload, message: question.trim().slice(0, 1000), department: inquiryDepartment }, requiresConfirmation: true };
    return {
      reply: `I can pass your inquiry to our ${teamLabel(inquiryDepartment)} team. Their reply will appear on your My Inquiries page. Shall I send it?`,
      actions: [...routed.filter((a) => !(a.type === 'client' && (a.name === 'schedule_appointment' || a.name === 'escalate_inquiry'))), confirmedHandOff],
      hits,
    };
  }

  // G8: no booking outside office hours or in the past (the mock defense booked 2:00 AM).
  const badSlot = routed.map(slotOf).find((slot) => slot && appointmentSlotProblem(slot.date, slot.time, input.now ?? new Date()));
  if (badSlot) {
    hits.push('G8-hours');
    console.warn('[philip] G8 refused a proposed slot:', badSlot.date, badSlot.time);
    return {
      reply: `${appointmentSlotProblem(badSlot.date, badSlot.time, input.now ?? new Date())} What day and time would suit you?`,
      actions: routed.filter((a) => !slotOf(a)),
      hits,
    };
  }

  // G6: a plain question is answered, not navigated away from (final eval 2026-10-04: "what is your
  // mission" opened the Company page once navigations stopped being dropped as malformed).
  const asksToGo = OPEN_REQUEST.test(input.message);
  const kept = asksToGo || !isQuestion(input.message) ? routed : routed.filter((a) => a.type !== 'navigate');
  if (kept.length !== routed.length) hits.push('G6');

  // G12: a booking nobody asked for goes, with the sentence offering it. The answer around it stays.
  const dropBooking = kept.some(isBooking) && !bookingInvited(input.message, input.history);
  if (dropBooking) hits.push('G12-booking');
  const g1 = vetoUninvitedEscalation({
    ...input,
    reply: dropBooking ? splitSentences(input.reply).filter((s) => !BOOKING_OFFER.test(s)).join(' ').trim() || ASK_WHAT_ABOUT : input.reply,
    actions: dropBooking ? kept.filter((a) => !isBooking(a)) : kept,
  });
  if (g1.hit) hits.push('G1');
  let reply = g1.reply;
  const actions = g1.actions;

  const g3 = checkFigureGrounding(reply, input.ctx, userTexts, input.message);
  hits.push(...g3.hits);
  reply = g3.reply;

  const g2 = repairFalseDenial(reply, input.message, input.ctx);
  if (g2.hit) hits.push('G2');
  reply = g2.reply;

  const g2b = repairStatusClaim(reply, input.ctx);
  if (g2b.hit) hits.push('G2-status');
  reply = g2b.reply;

  const g13 = guardPhotoIdentity(reply, input.ctx);
  if (g13.hit) hits.push('G13-photo');
  reply = g13.reply;

  const g4 = guardUnverifiedAbsence(reply, input.ctx);
  if (g4.hit) hits.push('G4');
  reply = g4.reply;

  const g5 = guardActionClaims(reply, actions);
  if (g5.hit) hits.push('G5');
  reply = sanitizeReplyForClients(g5.reply, actions.length > 0);

  const droppedNavigation = routed.find((a) => a.type === 'navigate' && !kept.includes(a));
  if (reply === EMPTY_REPLY_FALLBACK && input.reply.trim() !== EMPTY_REPLY_FALLBACK && actions.length === 0) {
    hits.push('G5-empty');
    reply = sanitizeReplyForClients(answerForEmptiedReply(input, droppedNavigation, userNewestFirst), false);
  } else if (g5.hit && droppedNavigation?.target && !/\?\s*$/.test(reply)) {
    // G6 dropped the page and G5 its announcement: offer it in words instead of leaving it unsaid.
    reply = `${reply} Would you like me to open ${pageLabel(droppedNavigation.target)} for you?`;
  }

  return { reply, actions, hits };
}
