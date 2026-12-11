/**
 * Answers composed straight from the Facts, for when the model cannot be used (2026-10-06: the Hugging
 * Face credits ran out and every customer got basic mode). Before this, basic mode knew a listing's
 * price and status and nothing else: "how many bedrooms", "which lots are available", "what is my
 * balance" all fell through to a passage or the keyword router (degraded-arm eval: account 0/8).
 *
 * Every figure, name and status here is copied from a record; nothing is computed except counts,
 * min/max and order. Each composer returns null when it has nothing certain to say, so the caller
 * falls through to the next one.
 */
import { formatPeso } from './time';
import { detectAccountNeed, isEstimatedListingPrice, publishedPrice, type AccountFacts } from './facts';
import type { CatalogueProperty, LotRow } from './dataSource';
import type { AccountSectionName } from './facts';
import { appointmentLabel, namedLotRefs, orderAppointments, SCREENS, specLine, type PhilipContext } from './context';
import { composePriceLine } from './compose';
import { ESTATE_DEFAULT_PRICE_PER_SQM, ESTATE_PRICE_PER_SQM_HIGH, lotTotalPrice } from '@/lib/lotPricing';
import { PURCHASE_STEPS, PURCHASE_STEP_STATUS_LABELS, summarizePurchaseProgress } from '@/lib/purchaseProgress';
import { normalizeText } from './text';

const LIST_MAX = 8;
const FEATURES_MAX = 6;
const NEARBY_MAX = 6;
const STAFF_TEXT_MAX = 160;

/** "Can I…", "How do I…", "What if…": a question about a process, not about a record. */
const PROCESS_QUESTION = /^(?:can|could|may) i\b|\bhow (?:do|can|could|should) i\b|\bwhat (?:if|happens)\b|\b(?:pwede|puwede|paano)\b/;

const lotLabel = (lot: LotRow) => `Block ${lot.block ?? '?'} Lot ${lot.number}`;
const lower = (s: string) => s.toLowerCase();

// ── One listing ──────────────────────────────────────────────────────────────────────────────────

const ASKS_NEARBY = /\b(?:near|nearby|close to|around|school|schools|mall|malls|hospital|church|bank|malapit|paaralan)\b/;
const ASKS_FEATURES = /\b(?:features?|amenit(?:y|ies)|include|includes|inclusions?|what does .* have)\b/;

/** A named listing's details: price and status first, then what was asked about. */
export function composeListingDetail(p: CatalogueProperty, message: string, stamp = ''): string {
  const text = normalizeText(message);
  const parts = [composePriceLine(p, stamp)];
  if (p.location) parts.push(`It is located at ${p.location}.`);
  const specs = specLine(p);
  if (specs) parts.push(specs);
  if (p.lotArea !== undefined) parts.push(`Lot area: ${p.lotArea} sqm.`);
  if (p.features.length && (ASKS_FEATURES.test(text) || !ASKS_NEARBY.test(text))) {
    parts.push(`Features: ${p.features.slice(0, FEATURES_MAX).join('; ')}.`);
  }
  if (p.nearbyPlaces.length && ASKS_NEARBY.test(text)) {
    parts.push(`Nearby: ${p.nearbyPlaces.slice(0, NEARBY_MAX).map((n) => (n.distance ? `${n.name} (${n.distance})` : n.name)).join('; ')}.`);
  }
  parts.push(`You can see everything on ${p.name}'s page under Browse Properties.`);
  return parts.join(' ');
}

// ── The whole catalogue ──────────────────────────────────────────────────────────────────────────

const LISTING_WORDS = /\b(?:house|houses|home|homes|property|properties|listing|listings|condo|condominium|units?|bahay)\b/;
const CHEAPEST = /\b(?:cheapest|least expensive|lowest price|most affordable|pinakamura)\b/;
const PRICIEST = /\b(?:most expensive|priciest|highest price|pinakamahal)\b/;
const HOW_MANY = /\b(?:how many|ilan|number of)\b/;
const PRICES = /\b(?:how much|magkano|prices?|presyo)\b/;
/** A condition the plain list cannot check: a type, a size, a budget, a place, renting. */
const QUALIFIER =
  /\b(?:commercial|industrial|residential|condo\w*|lease|leasing|rent\w*|bedrooms?|bathrooms?|pool|garage|under|below|above|over|less than|more than|cheaper than|near|within|million|quezon|manila|cavite|laguna|pampanga|makati|taguig|pasig|cebu|davao)\b/;
// About the listings themselves ("which houses are available"), never a process question that names a
// house ("what documents do I need to buy a house").
const WHICH_AVAILABLE =
  /\b(?:which|what|list|show me|ano(?:ng)?) (?:of (?:the|your) )?(?:houses|homes|properties|listings|units|bahay)\b|\b(?:houses|homes|properties|listings|units) (?:are |do you have )?(?:available|for sale|listed)\b|\bdo you have (?:any )?(?:houses|homes|properties|listings|units)(?: (?:available|for sale))?\s*[?.!]*$/;
// "Do you have properties FOR LEASE / IN MANILA / WITH A POOL" adds a condition the list cannot check,
// so only the bare form is answered with the list (the model path handles the rest).

const listingRow = (p: CatalogueProperty) => {
  const price = publishedPrice(p);
  return `- ${p.name}${p.type ? ` (${p.type})` : ''}: ${price === null ? 'price not published' : `${formatPeso(price)}${isEstimatedListingPrice(p) ? ' (estimated)' : ''}`}, ${lower(p.status ?? 'status not recorded')}`;
};

/** "What's the cheapest house", "how many properties", "which houses are available". */
export function composeCatalogueAnswer(message: string, catalogue: CatalogueProperty[], complete: boolean, stamp = ''): string | null {
  const text = normalizeText(message);
  if (!complete || catalogue.length === 0 || !LISTING_WORDS.test(text) || QUALIFIER.test(text)) return null;
  const priced = catalogue.filter((p) => publishedPrice(p) !== null && !isEstimatedListingPrice(p));
  const extreme = (pick: 'min' | 'max') => {
    if (priced.length === 0) return null;
    const values = priced.map((p) => publishedPrice(p) as number);
    const target = pick === 'min' ? Math.min(...values) : Math.max(...values);
    const hits = priced.filter((p) => publishedPrice(p) === target);
    const names = hits.map((p) => `${p.name} (${lower(p.status ?? 'status not recorded')})`).join(', ');
    return `The ${pick === 'min' ? 'lowest' : 'highest'} published price on Philview${stamp} is ${formatPeso(target)}: ${names}.`;
  };
  if (CHEAPEST.test(text)) return extreme('min');
  if (PRICIEST.test(text)) return extreme('max');
  const asked = HOW_MANY.test(text) || WHICH_AVAILABLE.test(text) || PRICES.test(text);
  if (!asked) return null;
  const onlyAvailable = /\bavailable\b/.test(text);
  const rows = (onlyAvailable ? catalogue.filter((p) => lower(p.status ?? '') === 'available') : catalogue).slice(0, LIST_MAX);
  if (rows.length === 0) return `None of the ${catalogue.length} listings on Philview is available right now${stamp}.`;
  const lead = onlyAvailable
    ? `${rows.length} of the ${catalogue.length} listings on Philview are available${stamp}:`
    : `There are ${catalogue.length} listings on Philview${stamp}:`;
  return [lead, ...rows.map(listingRow), 'You can see them all under Browse Properties.'].join('\n');
}

/**
 * "Houses under 12M" (2026-11-09): the AVAILABLE listings whose published price is at most `budget`,
 * cheapest first. An estimated lot price ("from") is a minimum, not a price, so it never qualifies.
 */
export function composeBudgetAnswer(budget: number, catalogue: CatalogueProperty[], stamp = ''): string {
  const available = catalogue.filter((p) => lower(p.status ?? '') === 'available' && publishedPrice(p) !== null && !isEstimatedListingPrice(p));
  const byPrice = (a: CatalogueProperty, b: CatalogueProperty) => (publishedPrice(a) as number) - (publishedPrice(b) as number);
  const within = available.filter((p) => (publishedPrice(p) as number) <= budget).sort(byPrice);
  if (within.length === 0) {
    const [cheapest] = [...available].sort(byPrice);
    return `None of the available listings on Philview${stamp} has a published price of ${formatPeso(budget)} or less.` +
      (cheapest ? ` The lowest published price among them is ${formatPeso(publishedPrice(cheapest) as number)} (${cheapest.name}).` : '');
  }
  const rows = within.slice(0, LIST_MAX).map(listingRow);
  const more = within.length > LIST_MAX ? [`...and ${within.length - LIST_MAX} more.`] : [];
  const lead = `${within.length} available listing${within.length === 1 ? ' has a' : 's have a'} published price of ${formatPeso(budget)} or less${stamp}:`;
  return [lead, ...rows, ...more, 'You can see them all under Browse Properties.'].join('\n');
}

// ── Lots ─────────────────────────────────────────────────────────────────────────────────────────

const BIGGEST = /\b(?:biggest|largest|widest|pinakamalaki)\b/;
const SMALLEST = /\b(?:smallest|pinakamaliit)\b/;

function describeLot(lot: LotRow, catalogue: CatalogueProperty[]): string {
  const area = lot.areaSqm ? `${lot.areaSqm} sqm` : 'area not published';
  if (lot.propertyId) {
    const house = catalogue.find((p) => p.id === lot.propertyId);
    const price = house ? publishedPrice(house) : null;
    return `${lotLabel(lot)} (${area}) is ${lot.status}, offered as house and lot${house ? ` with the ${house.name} design${price === null ? ' (price not published)' : `, listed at ${formatPeso(price)}`}` : ''}.`;
  }
  const total = lotTotalPrice(lot);
  return `${lotLabel(lot)} is a ${area} bare lot, ${lot.status}${total ? `, at ${formatPeso(total)}` : ''}.`;
}

/** A named lot, or the estate's lots in general. Only with every lot on record (`complete`). */
export function composeLotAnswer(message: string, lots: LotRow[], catalogue: CatalogueProperty[], complete: boolean): string | null {
  if (!complete || lots.length === 0) return null;
  const text = normalizeText(message);
  const named = namedLotRefs(message);
  if (named.length) {
    return named
      .map(({ block, number }) => {
        const lot = lots.find((l) => l.block === block && l.number.toUpperCase() === number);
        if (lot) return describeLot(lot, catalogue);
        const inBlock = lots
          .filter((l) => l.block === block)
          .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }))
          .map((l) => `Lot ${l.number}`);
        return `Block ${block} Lot ${number} is not one of the estate lots on Philview${inBlock.length ? `; Block ${block} has ${inBlock.join(', ')}` : ''}.`;
      })
      .join(' ');
  }
  if (PROCESS_QUESTION.test(text)) return null;
  const available = lots.filter((l) => l.status === 'available');
  const bare = available.filter((l) => !l.propertyId);
  const rate = `The estimated estate rate is ${formatPeso(ESTATE_DEFAULT_PRICE_PER_SQM)} to ${formatPeso(ESTATE_PRICE_PER_SQM_HIGH)} per sqm.`;
  if (BIGGEST.test(text) || SMALLEST.test(text)) {
    const sized = available.filter((l) => l.areaSqm);
    if (sized.length === 0) return null;
    const pick = sized.reduce((a, b) => ((BIGGEST.test(text) ? (b.areaSqm as number) > (a.areaSqm as number) : (b.areaSqm as number) < (a.areaSqm as number)) ? b : a));
    return `The ${BIGGEST.test(text) ? 'biggest' : 'smallest'} available lot: ${describeLot(pick, catalogue)}`;
  }
  const counts = `Malolos Heights Estate has ${lots.length} lots on record: ${available.length} available (${bare.length} bare lots, ${available.length - bare.length} offered with a house design), ${lots.filter((l) => l.status === 'reserved').length} reserved, ${lots.filter((l) => l.status === 'sold').length} sold.`;
  const rows = bare
    .slice()
    .sort((a, b) => (a.block ?? 0) - (b.block ?? 0) || a.number.localeCompare(b.number, undefined, { numeric: true }))
    .slice(0, LIST_MAX)
    .map((l) => {
      const total = lotTotalPrice(l);
      return `- ${lotLabel(l)}: ${l.areaSqm ? `${l.areaSqm} sqm` : 'area not published'}${total ? `, ${formatPeso(total)}` : ''}`;
    });
  return [counts, rate, ...(rows.length ? ['Available bare lots:', ...rows] : []), 'The site plan is Map View under Browse Properties.'].join('\n');
}

// ── The customer's own records ───────────────────────────────────────────────────────────────────

const date = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const clip = (s: string) => (s.length > STAFF_TEXT_MAX ? `${s.slice(0, STAFF_TEXT_MAX - 1)}…` : s);

function balanceLine(account: AccountFacts): string | null {
  const s = account.sections.balance;
  if (s.state !== 'loaded') return null;
  const r = s.data.record;
  const next = date(r.nextPaymentDate);
  return `Your Total Due (still owed) is ${formatPeso(r.totalDue)}, your Monthly Due is ${formatPeso(r.monthlyDue)}${next ? `, next payment date ${next}` : ''}, and your Available Balance (credit) is ${formatPeso(r.availableBalance)}.`;
}

function scheduleLine(account: AccountFacts): string | null {
  const s = account.sections.schedule;
  if (s.state !== 'loaded') return null;
  return s.data
    .slice(0, 3)
    .map((row) =>
      row.nextDue
        ? `For ${row.propertyName}, your next payment is ${formatPeso(row.nextDue.amount)}, due ${row.nextDue.dueDateIso} (monthly amortization ${formatPeso(row.monthlyAmortization)}; ${row.paidPeriods} of ${row.totalPeriods} payments made).`
        : `For ${row.propertyName}, no payment is outstanding (${row.paidPeriods} of ${row.totalPeriods} payments made).`
    )
    .join(' ');
}

function appointmentsLine(account: AccountFacts, todayIso: string): string | null {
  const s = account.sections.appointments;
  if (s.state !== 'loaded') return null;
  const next = orderAppointments(s.data, todayIso).find((a) => appointmentLabel(a, todayIso) === 'UPCOMING');
  if (!next) return 'You have no upcoming appointment.';
  return `Your next appointment is on ${next.date} at ${next.time}: ${next.type} for ${next.propertyName}, status ${lower(next.status)}.`;
}

function quotationsLine(account: AccountFacts, todayIso: string): string | null {
  const s = account.sections.quotations;
  if (s.state !== 'loaded') return null;
  const q = [...s.data].sort((a, b) => b.sortMs - a.sortMs)[0];
  const expired = q.status === 'sent' && q.validUntilIso !== null && q.validUntilIso < todayIso;
  return `Your latest quotation is for ${q.propertyName}: total price ${formatPeso(q.totalPrice)}, estimated monthly amortization ${formatPeso(q.estimatedMonthlyAmortization)}, status ${q.status}${expired ? ' (expired)' : ''}${q.validUntilIso ? `, valid until ${q.validUntilIso}` : ''}.`;
}

function requestsLine(account: AccountFacts, message: string): string | null {
  const s = account.sections.requests;
  if (s.state !== 'loaded') return null;
  const wantsDocs = /\b(?:document|documents|copy|copies|photocopy|contract|statement|dokumento)\b/.test(normalizeText(message));
  const iq = [...s.data.inquiries].sort((a, b) => b.sortMs - a.sortMs)[0];
  const dr = [...s.data.documentRequests].sort((a, b) => b.sortMs - a.sortMs)[0];
  const inquiry = iq
    ? `Your latest inquiry (${iq.date}, about ${iq.propertyName}) is ${lower(iq.status)}${iq.response ? `; staff response: "${clip(iq.response)}"` : '; no staff response yet'}.`
    : null;
  const doc = dr ? `Your latest document request (${dr.documentType}) is ${lower(dr.status)}${dr.staffNote ? `; staff note: "${clip(dr.staffNote)}"` : ''}.` : null;
  return (wantsDocs ? [doc, inquiry] : [inquiry, doc]).filter(Boolean).join(' ') || null;
}

function progressLine(account: AccountFacts): string | null {
  const s = account.sections.progress;
  if (s.state !== 'loaded') return null;
  return s.data
    .slice(0, 2)
    .map((p) => {
      const summary = summarizePurchaseProgress(p.steps);
      const done = PURCHASE_STEPS.filter((step) => p.steps[step.key].status === 'done').map((step) => step.label);
      return `${p.propertyName || 'Your property'}: ${summary.done} of ${summary.applicable} steps done${done.length ? ` (${done.join(', ')})` : ''}; current step: ${summary.current ? `${summary.current.label} (${PURCHASE_STEP_STATUS_LABELS[p.steps[summary.current.key].status].toLowerCase()})` : 'all done'}.`;
    })
    .join(' ');
}

const OWN =
  /\b(?:my|ko|kong|aking|akin)\b|\bdo i have (?:a|an|any)\b|\bmeron (?:ba )?akong\b|\b(?:do i (?:still )?owe|have i paid|i still (?:have to|need to) pay)\b/;

export function asksOwnRecord(message: string): boolean {
  const text = normalizeText(message);
  return OWN.test(text) && !PROCESS_QUESTION.test(text);
}

const MONEY_WORDS = /\b(?:financ\w*|money|pay|paid|payments?|transactions?|owe|owed|bayad|hulog|utang)\b/;

/**
 * The sections a question about the customer's own record needs. detectAccountNeed() first; when it
 * finds none ("What are my finances like?", "Show me my transactions" — the model path covers those
 * with needAccount), money words mean the balance and the schedule.
 */
export function recordSectionsFor(message: string): Set<AccountSectionName> {
  const need = detectAccountNeed(message);
  if (need.size > 0 || !asksOwnRecord(message)) return need;
  return MONEY_WORDS.test(normalizeText(message)) ? new Set<AccountSectionName>(['balance', 'schedule']) : need;
}

/** Basic mode should read the customer's records first: a verified customer asks about a section not read yet. */
export function wantsUnreadRecords(ctx: PhilipContext, message: string): boolean {
  if (ctx.account.access !== 'verified' || !asksOwnRecord(message)) return false;
  return [...recordSectionsFor(message)].some((name) => ctx.account.sections[name].state === 'not-loaded');
}

const NONE_TEXT: Record<AccountSectionName, string> = {
  balance: 'No balance has been recorded on your account yet.',
  schedule: 'No payment schedule has been set up on your account yet.',
  appointments: 'You have no appointments.',
  requests: 'You have not sent any inquiries or document requests.',
  quotations: 'No quotation has been issued to you yet.',
  progress: 'No purchase in progress has been recorded on your account.',
};

/**
 * The customer's own records for the sections the message asks about (`need`, from
 * detectAccountNeed). Null when none of them was read, so a guest or an unverified token falls through.
 */
export function composeAccountAnswer(message: string, account: AccountFacts, need: Set<AccountSectionName>, todayIso: string): string | null {
  // detectAccountNeed is deliberately broad (it decides what the MODEL may see); answering without a
  // model needs a question about the customer's own record. "Can I pay by GCash?" and "What if I
  // can't pay on time?" are process questions and got the balance before this check.
  if (account.access !== 'verified' || need.size === 0 || !asksOwnRecord(message)) return null;
  const order: AccountSectionName[] = ['balance', 'schedule', 'appointments', 'quotations', 'requests', 'progress'];
  const lines: string[] = [];
  const screens = new Set<string>();
  for (const name of order) {
    if (!need.has(name)) continue;
    const section = account.sections[name];
    if (section.state === 'not-loaded') continue;
    screens.add(SCREENS[name]);
    if (section.state === 'unavailable') {
      lines.push(`I couldn't check your ${name === 'requests' ? 'requests' : name} just now.`);
      continue;
    }
    if (section.state === 'none') {
      lines.push(NONE_TEXT[name]);
      continue;
    }
    const line =
      name === 'balance' ? balanceLine(account)
      : name === 'schedule' ? scheduleLine(account)
      : name === 'appointments' ? appointmentsLine(account, todayIso)
      : name === 'quotations' ? quotationsLine(account, todayIso)
      : name === 'requests' ? requestsLine(account, message)
      : progressLine(account);
    if (line) lines.push(line);
  }
  if (lines.length === 0) return null;
  return `${lines.join(' ')} You can see the details on ${[...screens].join(' and ')}.`;
}
