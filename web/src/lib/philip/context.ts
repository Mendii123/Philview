/**
 * The single deterministic step that builds what the model is told (Philip Grounded Core Plan,
 * request-flow step 4). It replaces both routes' buildMcpContextSummary twins, formatContextBlock and
 * the messageNeedsKnowledge gate.
 *
 * The Facts always carry the company card, every listing and the estate's lots (Tier 0: no keyword
 * or model gate, so "what is philstar all about" and "What is the price of Tierra Vista?" never depend
 * on retrieval), then the most relevant knowledge passages (Tier 1, BM25), then the customer's own
 * records when the conversation is about their account. Every section says LOADED / NONE ON RECORD /
 * COULD NOT CHECK / NOT LOADED, so a failed read is never presented as "there is none".
 */
import {
  ACCOUNT_LIST_MAX,
  APPOINTMENTS_LIST_MAX,
  CARD_DESCRIPTION_CHARS,
  CARD_FEATURES_MAX,
  CARD_NEARBY_MAX,
  CATALOGUE_FULL_CARDS_MAX,
  CATALOGUE_ROWS_MAX,
  FACTS_CHARS,
  KNOWLEDGE_CHARS,
  LOTS_LIST_MAX,
  PASSAGE_CHARS,
} from './config';
import { AUTHORITY_LABELS, type Passage } from './corpus';
import type { CatalogueProperty, LotRow } from './dataSource';
import {
  detectAccountNeed,
  formatPhotoMatchFact,
  loadAccountFacts,
  validatePhotoMatch,
  publishedPrice,
  isEstimatedListingPrice,
  resolveFocusProperties,
  type AccountAccess,
  type AccountFacts,
  type AccountSection,
  type AccountSectionName,
  type PhotoMatchFacts,
  type PublicFacts,
} from './facts';
import type { PhilipDataSource } from './dataSource';
import { ACCOUNT_SECTIONS, isAvailableListing } from './facts';
import { TAKEN_LISTING_NOTICE } from '@/lib/listingAccess';
import type { ChatTurn } from './history';
import type { IdentityResult } from './identity';
import { companyIntent, isQuestion } from './intents';
import { ESTATE_DEFAULT_PRICE_PER_SQM, ESTATE_PRICE_PER_SQM_HIGH, lotTotalPrice } from '@/lib/lotPricing';
import { PURCHASE_STEPS, PURCHASE_STEP_STATUS_LABELS, summarizePurchaseProgress } from '@/lib/purchaseProgress';
import { buildRetrievalQuery, retrievePassages, type ScoredPassage } from './retrieve';
import { customerGuideKnowledge, type GuidePlatform } from '@/lib/customerGuide';
import { buildCompanyCard } from './rules';
import { formatPeso, manilaClock, manilaDateIso } from './time';

/** Free text written by staff (an appointment note, a purchase-step note) is cut to this in the Facts. */
const STAFF_TEXT_CHARS = 300;

export type SectionLabel = 'LOADED' | 'NONE ON RECORD' | 'COULD NOT CHECK' | 'NOT LOADED' | 'NOT SIGNED IN';

export interface PhilipContext {
  /** The Facts block, ready to embed in a system prompt. */
  text: string;
  focus: CatalogueProperty[];
  retrieval: { confident: boolean; topScore: number; passageIds: string[]; top: Passage | null };
  sections: {
    catalogue: SectionLabel;
    lots: SectionLabel;
    account: Record<AccountSectionName, SectionLabel>;
    accountAccess: AccountAccess;
  };
  publicFacts: PublicFacts;
  account: AccountFacts;
  /** The message is about the company itself (a Tier-0 intent the company card answers). */
  companyIntent: boolean;
  /** A stamp to carry into any sentence composed from a stale snapshot, e.g. " (as of 14:05)". */
  staleStamp: string;
  /** The customer's photo search result, checked against the catalogue (photo search v2). */
  photoMatch: PhotoMatchFacts | null;
}

export interface BuildContextInput {
  clientPlatform?: GuidePlatform;
  currentPage?: string;
  data: PhilipDataSource;
  publicFacts: PublicFacts;
  identity: IdentityResult;
  message: string;
  history: ChatTurn[];
  appStatePropertyId?: string;
  now: Date;
  /** The model asked for the customer's records (`needAccount`): load every section. */
  loadAllAccount?: boolean;
  /** The client's `photoMatch` field, unchecked (validated here against the catalogue). */
  photoMatch?: unknown;
}

/**
 * Records on demand (Bench, 2026-10-04). The keyword fast path (`detectAccountNeed`) misses natural
 * wording ("What are my finances like?"), so when the records are not loaded the model may answer
 * `{"needAccount":true}` and the route builds the Facts again with every section, for the verified
 * uid only. The Privacy Policy's rule holds: the records go to the model only when the customer asks
 * about their own account.
 */
export const NEED_ACCOUNT_INSTRUCTION =
  'If answering needs ANY of the customer\'s own records (their balance, finances, payments, payment schedule, appointments, inquiries, document requests, quotations or purchase progress), reply with ONLY {"needAccount":true} and nothing else; their records will then be provided. Never say you cannot see their records.';

/** The model's answer asks for the records. */
export const asksForAccount = (raw: string | null | undefined): boolean => !!raw && /"needAccount"\s*:\s*true/.test(raw);

/** A second pass can add something: a verified, non-archived customer with a section still unread. */
export const canRequestAccount = (ctx: PhilipContext): boolean =>
  ctx.sections.accountAccess === 'verified' && Object.values(ctx.sections.account).some((l) => l === 'NOT LOADED');

export function accountAccessFor(identity: IdentityResult): { access: AccountAccess; uid: string | null } {
  switch (identity.status) {
    case 'verified':
      return identity.user.archived ? { access: 'archived', uid: null } : { access: 'verified', uid: identity.user.uid };
    case 'none':
      return { access: 'not-signed-in', uid: null };
    default:
      return { access: 'could-not-verify', uid: null };
  }
}

const label = (section: AccountSection<unknown>): SectionLabel =>
  section.state === 'loaded'
    ? 'LOADED'
    : section.state === 'none'
      ? 'NONE ON RECORD'
      : section.state === 'unavailable'
        ? 'COULD NOT CHECK'
        : 'NOT LOADED';

/** Cut at a line or sentence boundary at or before `max` characters. */
export function truncateAtBoundary(text: string, max: number): string {
  if (text.length <= max) return text;
  const slice = text.slice(0, max);
  const cut = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf('. '));
  return `${(cut > max * 0.5 ? slice.slice(0, cut + 1) : slice).trimEnd()} …`;
}

// ── Listings ─────────────────────────────────────────────────────────────────────────────────────

export function priceText(property: CatalogueProperty): string {
  const price = publishedPrice(property);
  return price === null ? 'not published (quote no figure for it)' : `${formatPeso(price)}${isEstimatedListingPrice(property) ? ' (estimated lot total; confirm final quote with PMDI)' : ''}`;
}

export function specLine(p: CatalogueProperty): string | null {
  const parts: string[] = [];
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (p.bedrooms !== undefined) parts.push(count(p.bedrooms, 'bedroom', 'bedrooms'));
  if (p.bathrooms !== undefined) parts.push(count(p.bathrooms, 'bathroom', 'bathrooms'));
  if (p.floorArea !== undefined) parts.push(`floor area ${p.floorArea} sqm`);
  if (p.stories !== undefined) parts.push(count(p.stories, 'storey', 'storeys'));
  if (p.parkingSlots !== undefined) parts.push(count(p.parkingSlots, 'parking slot', 'parking slots'));
  if (parts.length === 0) return null;
  return p.specsVerified
    ? `Specs: ${parts.join(', ')}.`
    : `Specs (as listed, not yet confirmed by PMDI): ${parts.join(', ')}.`;
}

export function formatListingCard(p: CatalogueProperty, lots: LotRow[] = []): string {
  if (!isAvailableListing(p)) {
    return `- ${p.name}${p.type ? ` (${p.type})` : ''} | Status: ${p.status ?? 'not recorded'} | No longer available. Give no price or details and offer no booking or inquiry about it; say: "${TAKEN_LISTING_NOTICE}"`;
  }
  const head = [
    `${p.name}${p.type ? ` (${p.type})` : ''}`,
    `Status: ${p.status ?? 'not recorded'}`,
    `Price: ${priceText(p)}`,
    p.location ? `Location: ${p.location}` : null,
  ].filter(Boolean).join(' | ');
  const parcel = lots.find((l) => l.propertyId === p.id) ?? (p.lotId ? lots.find((l) => l.id === p.lotId) : undefined);
  const lines = [
    `- ${head}`,
    specLine(p),
    p.lotArea !== undefined ? `Lot area: ${p.lotArea} sqm.` : null,
    parcel ? `Parcel: Block ${parcel.block ?? '?'} Lot ${parcel.number}.` : null,
    p.paymentScheme ? `Payment scheme: ${p.paymentScheme}.` : null,
    p.completionYear ? `Completion year: ${p.completionYear}.` : null,
    p.features.length ? `Features: ${p.features.slice(0, CARD_FEATURES_MAX).join('; ')}.` : null,
    p.nearbyPlaces.length
      ? `Nearby: ${p.nearbyPlaces.slice(0, CARD_NEARBY_MAX).map((n) => (n.distance ? `${n.name} (${n.distance})` : n.name)).join('; ')}.`
      : null,
    p.description ? `Description: ${truncateAtBoundary(p.description, CARD_DESCRIPTION_CHARS)}` : null,
  ].filter((line): line is string => Boolean(line));
  return lines.map((line, i) => (i === 0 ? line : `  ${line}`)).join('\n');
}

function formatCatalogue(facts: PublicFacts, focus: CatalogueProperty[], stamp: string): string {
  const section = facts.catalogue;
  if (section.state === 'unavailable') {
    return 'LISTINGS: COULD NOT CHECK (the listings could not be read just now). Do not say there are no listings; say you could not check them right now.';
  }
  const all = section.data;
  if (all.length === 0) return 'LISTINGS: NONE ON RECORD (there are no listings in the catalogue).';
  const lots = facts.lots.state === 'loaded' ? facts.lots.data : [];
  const statusCounts = new Map<string, number>();
  for (const p of all) statusCounts.set(p.status ?? 'not recorded', (statusCounts.get(p.status ?? 'not recorded') ?? 0) + 1);
  const header = `LISTINGS: LOADED${stamp} — ${all.length} listings (${[...statusCounts].map(([s, n]) => `${n} ${s}`).join(', ')}). ${all.length > CATALOGUE_ROWS_MAX ? `Only the first ${CATALOGUE_ROWS_MAX} are listed below; for any other, say you can check a listing the customer names.` : "These are ALL of PMDI's listings on Philview."} A price reading "not published" must not be quoted.`;
  if (all.length <= CATALOGUE_FULL_CARDS_MAX) {
    return [header, ...all.map((p) => formatListingCard(p, lots))].join('\n');
  }
  const focusIds = new Set(focus.map((p) => p.id));
  const rows = all.slice(0, CATALOGUE_ROWS_MAX).map((p) => `- ${p.name} | ${p.type ?? ''} | ${p.status ?? ''} | ${priceText(p)}`);
  const cards = all.filter((p) => focusIds.has(p.id)).slice(0, 3).map((p) => formatListingCard(p, lots));
  return [header, ...rows, ...(cards.length ? ['Details of the listings in this conversation:', ...cards] : [])].join('\n');
}

// ── Lots ─────────────────────────────────────────────────────────────────────────────────────────

const lotLabel = (lot: LotRow) => `Block ${lot.block ?? '?'} Lot ${lot.number}`;

const VENUE_NAME_MAX = 80;
const VENUES_HEADER ='VENUES (active; book a "Venues & Events Consultation" on the Appointments page):';

/** Active venues by name and capacity (never notes); booking one is a consultation with marketing. */
function formatVenues(facts: PublicFacts): string {
  const section = facts.venues;
  if (section.state === 'unavailable') return `${VENUES_HEADER} COULD NOT CHECK just now. Still explain how to book a venue consultation.`;
  if (section.data.length === 0) return `${VENUES_HEADER} NONE ON RECORD. The marketing team can still discuss venues and events in a consultation.`;
  // Staff-entered text reaches the prompt: one line, capped (security review 2026-10-04).
  const safeName = (name: string) => name.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, VENUE_NAME_MAX);
  return [VENUES_HEADER, ...section.data.map((v) => `  - ${safeName(v.name)}${v.capacity ? ` (capacity ${v.capacity})` : ''}`)].join('\n');
}

function formatLots(facts: PublicFacts, stamp: string): string {
  const section = facts.lots;
  if (section.state === 'unavailable') {
    return `ESTATE LOTS: COULD NOT CHECK (the lot records could not be read just now). The estimated estate rate is ${formatPeso(ESTATE_DEFAULT_PRICE_PER_SQM)} to ${formatPeso(ESTATE_PRICE_PER_SQM_HIGH)} per sqm. Do not say there are no lots.`;
  }
  const lots = [...section.data].sort(
    (a, b) => (a.block ?? 1e9) - (b.block ?? 1e9) || a.number.localeCompare(b.number, undefined, { numeric: true })
  );
  if (lots.length === 0) return 'ESTATE LOTS: NONE ON RECORD.';
  const catalogue = facts.catalogue.state === 'loaded' ? facts.catalogue.data : [];
  const house = (lot: LotRow) => (lot.propertyId ? catalogue.find((p) => p.id === lot.propertyId) ?? null : null);
  const count = (status: string) => lots.filter((l) => l.status === status).length;
  const available = lots.filter((l) => l.status === 'available');
  const bare = available.filter((l) => !l.propertyId).length;
  const lines = [
    `ESTATE LOTS (Malolos Heights Estate): LOADED${stamp} — ${lots.length} lots on record: ${count('available')} available (${bare} bare lots, ${available.length - bare} offered with a house design), ${count('reserved')} reserved, ${count('sold')} sold, ${count('not-available')} not available.`,
    `Estimated estate rate: ${formatPeso(ESTATE_DEFAULT_PRICE_PER_SQM)} to ${formatPeso(ESTATE_PRICE_PER_SQM_HIGH)} per sqm (${formatPeso(ESTATE_DEFAULT_PRICE_PER_SQM)} is printed on the subdivision plan). Bare-lot totals below are computed by Philview as area x ${formatPeso(ESTATE_DEFAULT_PRICE_PER_SQM)}, the low end, and are indicative.`,
  ];
  if (lots.length <= LOTS_LIST_MAX) {
    lines.push(`These are ALL the lots on record: a block and lot not listed below is not one of the estate lots on Philview, so say exactly that (never "I don't have that information") and name the listed lots in that block.`);
    for (const lot of lots) {
      // One buyer per house: a parcel that is not available gets its label and status only.
      if (lot.status !== 'available') {
        lines.push(`- ${lotLabel(lot)}: ${lot.status}, no longer available (give no area, price or details).`);
        continue;
      }
      const area = lot.areaSqm ? `${lot.areaSqm} sqm` : 'area not published';
      const design = house(lot);
      if (lot.propertyId) {
        const listing = design ? `the ${design.name} design (that listing is ${design.status ?? 'without a recorded status'}; quote its price, not a lot price)` : 'a house design';
        lines.push(`- ${lotLabel(lot)}: ${area}, parcel ${lot.status}, offered as house and lot with ${listing}.`);
      } else {
        const total = lotTotalPrice(lot);
        const rate = lot.pricePerSqm ? ` at its own rate of ${formatPeso(lot.pricePerSqm)} per sqm` : ' at the published rate';
        lines.push(`- ${lotLabel(lot)}: ${area}, ${lot.status}, bare lot${total ? `, ${formatPeso(total)}${rate}` : ''}.`);
      }
    }
  } else {
    lines.push('The individual lots are NOT listed here (too many): never say a block and lot is not on record; point to the Site Plan on the Properties page.');
  }
  return lines.join('\n');
}

// ── Knowledge ────────────────────────────────────────────────────────────────────────────────────

function formatKnowledge(passages: ScoredPassage[], budget: number): { text: string; ids: string[] } {
  const header =
    'Company knowledge base (retrieved passages, most relevant first; authoritative for policy, process, and requirement questions; answer such questions only from this, never from memory):';
  const blocks: string[] = [];
  const ids: string[] = [];
  let used = header.length;
  for (const { passage } of passages) {
    const block = `[${AUTHORITY_LABELS[passage.authority]}] ${passage.title}\n${truncateAtBoundary(passage.text, PASSAGE_CHARS)}`;
    if (blocks.length > 0 && used + block.length > budget) break;
    blocks.push(block);
    ids.push(passage.id);
    used += block.length + 2;
  }
  if (blocks.length === 0) return { text: `${header}\n(no passage matched this question)`, ids };
  return { text: [header, ...blocks].join('\n\n'), ids };
}

// ── Appointments ─────────────────────────────────────────────────────────────────────────────────
// Status before date (2026-10-04): a Cancelled booking dated next month was labelled UPCOMING and
// read back to the customer as "your next appointment".
type AppointmentLike = { date: string; time: string; status: string };
const isCancelled = (status: string) => /^cancel+ed$/i.test(status.trim());
const isCompleted = (status: string) => /^(completed|done|finished)$/i.test(status.trim());

export function appointmentLabel(a: AppointmentLike, todayIso: string): string {
  if (isCancelled(a.status)) return 'CANCELLED (not upcoming)';
  if (isCompleted(a.status)) return 'COMPLETED';
  return a.date >= todayIso ? 'UPCOMING' : 'past';
}

/** Live upcoming bookings first (soonest first), then everything else newest first. */
export function orderAppointments<T extends AppointmentLike>(rows: readonly T[], todayIso: string): T[] {
  const live = (a: T) => appointmentLabel(a, todayIso) === 'UPCOMING';
  const key = (a: T) => `${a.date} ${a.time}`;
  return [
    ...rows.filter(live).sort((a, b) => key(a).localeCompare(key(b))),
    ...rows.filter((a) => !live(a)).sort((a, b) => key(b).localeCompare(key(a))),
  ];
}

// ── Account ──────────────────────────────────────────────────────────────────────────────────────

export const SCREENS: Record<AccountSectionName, string> = {
  balance: 'the Balance page',
  schedule: 'the Balance page',
  appointments: 'the Appointments page',
  requests: 'the My Inquiries and My Documents pages',
  quotations: 'the Quotations section of the Balance page',
  progress: 'the My Properties page',
};

const TITLES: Record<AccountSectionName, string> = {
  balance: 'Balance',
  schedule: 'Payment schedule',
  appointments: 'Appointments',
  requests: 'Inquiries and document requests',
  quotations: 'Quotations',
  progress: 'Purchase progress',
};

const NONE_MEANS: Record<AccountSectionName, string> = {
  balance: 'no balance has been recorded for this customer yet',
  schedule: 'no payment schedule has been set up for this customer yet',
  appointments: 'this customer has no appointments',
  requests: 'this customer has sent no inquiries or document requests',
  quotations: 'no quotation has been issued to this customer',
  progress: 'no purchase in progress has been recorded for this customer',
};

function formatAccountSection(name: AccountSectionName, account: AccountFacts, todayIso: string): string {
  const section = account.sections[name];
  const title = TITLES[name];
  if (section.state === 'not-loaded') {
    return `${title}: NOT LOADED (not asked about yet; if the answer needs it, reply with ONLY {"needAccount":true}).`;
  }
  if (section.state === 'unavailable') return `${title}: COULD NOT CHECK (the read failed just now; never say there is none; point to ${SCREENS[name]}).`;
  // Spelled out (QA bank 2026-10-04): a bare "NONE ON RECORD." was read as missing information, so
  // "Show me my payment schedule" got "I don't have that information" instead of "you have none yet".
  if (section.state === 'none') {
    return `${title}: NONE ON RECORD (checked: ${NONE_MEANS[name]}; this IS the answer: tell the customer plainly, and point to ${SCREENS[name]}).`;
  }
  switch (name) {
    case 'balance': {
      const { record, source } = (section as Extract<AccountFacts['sections']['balance'], { state: 'loaded' }>).data;
      const next = record.nextPaymentDate ? record.nextPaymentDate.toISOString().slice(0, 10) : 'none scheduled';
      return [
        `${title}: LOADED${source === 'legacy' ? ' (from older account fields; the Balance page is authoritative)' : ' (the same figures as the Balance page)'}`,
        `  Total Due (still owed): ${formatPeso(record.totalDue)}; Monthly Due: ${formatPeso(record.monthlyDue)}; Next Payment Date: ${next}; Available Balance (credit): ${formatPeso(record.availableBalance)}; Reserved Amount: ${formatPeso(record.reservedAmount)}; Total Paid: ${formatPeso(record.totalPaid)}.`,
      ].join('\n');
    }
    case 'schedule': {
      const rows = (section as Extract<AccountFacts['sections']['schedule'], { state: 'loaded' }>).data;
      return [
        `${title}: LOADED`,
        ...rows.slice(0, ACCOUNT_LIST_MAX).map((s) => {
          const next = s.nextDue ? `next payment: period ${s.nextDue.periodNumber}, due ${s.nextDue.dueDateIso}, ${formatPeso(s.nextDue.amount)} (${s.nextDue.status})` : 'no payment outstanding';
          return `  - ${s.propertyName}: total price ${formatPeso(s.totalPrice)}; down payment ${formatPeso(s.downPayment)}; monthly amortization ${formatPeso(s.monthlyAmortization)}; ${s.termMonths} months at ${s.interestRate}% a year; ${s.paidPeriods} of ${s.totalPeriods} payments made; ${next}.`;
        }),
      ].join('\n');
    }
    case 'appointments': {
      const rows = (section as Extract<AccountFacts['sections']['appointments'], { state: 'loaded' }>).data;
      const ordered = orderAppointments(rows, todayIso);
      const shown = ordered.slice(0, APPOINTMENTS_LIST_MAX);
      const anyLive = ordered.some((a) => appointmentLabel(a, todayIso) === 'UPCOMING');
      return [
        `${title}: LOADED (showing ${shown.length} of ${ordered.length}; upcoming first, then past)`,
        ...(anyLive ? [] : ['  NO UPCOMING appointment: the customer has none scheduled (this IS the answer to "when is my next appointment").']),
        ...shown.map((a) =>
          `  - ${appointmentLabel(a, todayIso)}: ${a.date} ${a.time}, ${a.type} for ${a.propertyName}, status ${a.status}${a.department ? `, ${a.department} team` : ''}${a.responseNote ? `; staff note: "${a.responseNote.slice(0, STAFF_TEXT_CHARS)}"` : ''} (appointmentId ${a.id})`
        ),
      ].join('\n');
    }
    case 'requests': {
      const { inquiries, documentRequests } = (section as Extract<AccountFacts['sections']['requests'], { state: 'loaded' }>).data;
      const iq = [...inquiries].sort((a, b) => b.sortMs - a.sortMs);
      const dr = [...documentRequests].sort((a, b) => b.sortMs - a.sortMs);
      return [
        `${title}: LOADED`,
        `  Inquiries (showing ${Math.min(iq.length, ACCOUNT_LIST_MAX)} of ${iq.length}, newest first):`,
        ...iq.slice(0, ACCOUNT_LIST_MAX).map((q) => `  - ${q.date}: about ${q.propertyName}, "${q.message}", status ${q.status}${q.response ? `; staff response: "${q.response}"` : '; no staff response yet'}`),
        `  Document requests (showing ${Math.min(dr.length, ACCOUNT_LIST_MAX)} of ${dr.length}, newest first):`,
        ...dr.slice(0, ACCOUNT_LIST_MAX).map((d) => `  - ${d.documentType}: status ${d.status}${d.staffNote ? `; staff note: "${d.staffNote}"` : ''}`),
      ].join('\n');
    }
    case 'quotations': {
      const rows = [...(section as Extract<AccountFacts['sections']['quotations'], { state: 'loaded' }>).data].sort((a, b) => b.sortMs - a.sortMs);
      return [
        `${title}: LOADED (showing ${Math.min(rows.length, ACCOUNT_LIST_MAX)} of ${rows.length}, newest first)`,
        ...rows.slice(0, ACCOUNT_LIST_MAX).map((q) => {
          const expired = q.status === 'sent' && q.validUntilIso !== null && q.validUntilIso < todayIso;
          return `  - ${q.propertyName}: total price ${formatPeso(q.totalPrice)}; down payment ${q.downPaymentPercentage}% (${formatPeso(q.downPayment)}); loan ${formatPeso(q.loanAmount)}; interest ${q.interestRate}% a year; ${q.termMonths} months; estimated monthly amortization ${formatPeso(q.estimatedMonthlyAmortization)}; status ${q.status}${expired ? ' (EXPIRED)' : ''}; valid until ${q.validUntilIso ?? 'not recorded'}.`;
        }),
      ].join('\n');
    }
    case 'progress': {
      const rows = (section as Extract<AccountFacts['sections']['progress'], { state: 'loaded' }>).data;
      return [
        `${title}: LOADED`,
        ...rows.slice(0, ACCOUNT_LIST_MAX).map((p) => {
          const summary = summarizePurchaseProgress(p.steps);
          const steps = PURCHASE_STEPS.map((s) => `${s.label}: ${PURCHASE_STEP_STATUS_LABELS[p.steps[s.key].status]}${p.steps[s.key].note ? ` (${String(p.steps[s.key].note).slice(0, STAFF_TEXT_CHARS)})` : ''}`).join('; ');
          return `  - ${p.propertyName || 'Your property'}: ${summary.done} of ${summary.applicable} steps done; current step: ${summary.current?.label ?? 'all done'}. ${steps}.`;
        }),
      ].join('\n');
    }
    default:
      return `${title}: NOT LOADED.`;
  }
}

function formatAccount(account: AccountFacts, todayIso: string): string {
  switch (account.access) {
    case 'not-signed-in':
      return "CUSTOMER'S OWN RECORDS: NOT SIGNED IN. No account data is available; if asked, say they need to be signed in and point to the relevant page.";
    case 'could-not-verify':
      return "CUSTOMER'S OWN RECORDS: COULD NOT CHECK (the customer's sign-in could not be verified just now). Never say they have no records; say you couldn't check them right now and point to the relevant page.";
    case 'archived':
      return "CUSTOMER'S OWN RECORDS: NOT AVAILABLE for this account. Do not discuss account records.";
    default:
      break;
  }
  const names = Object.keys(account.sections) as AccountSectionName[];
  const anyRequested = names.some((n) => account.sections[n].state !== 'not-loaded');
  if (!anyRequested) {
    return `CUSTOMER'S OWN RECORDS (verified customer): NOT LOADED yet. ${NEED_ACCOUNT_INSTRUCTION}`;
  }
  return [
    "CUSTOMER'S OWN RECORDS (verified, signed-in customer; their own data only):",
    ...names.map((name) => formatAccountSection(name, account, todayIso)),
  ].join('\n');
}

const NAMED_LOT = /\b(?:block|blk)\.?\s*(\d+)\s*,?\s*lot\s*(\d+[a-z]?)\b/gi;

/** Every "Block X Lot Y" (or "blk X, lot Y") in the text. */
export function namedLotRefs(text: string): Array<{ block: number; number: string }> {
  return [...text.matchAll(NAMED_LOT)].map((m) => ({ block: Number(m[1]), number: m[2].toUpperCase() }));
}

/**
 * The lots the customer named, looked up in code (Q78, 2026-10-05: "How much is Block 8 Lot 1?" got
 * "I don't have that information" although the full lot list showed it is not one of the estate's
 * lots; a rule alone did not hold). Only when every lot is listed, so "not on record" is a fact.
 */
function namedLotsLine(facts: PublicFacts, message: string): string {
  if (facts.lots.state !== 'loaded' || facts.lots.data.length === 0 || facts.lots.data.length > LOTS_LIST_MAX) return '';
  const lots = facts.lots.data;
  const named = namedLotRefs(message);
  const lines = named.map(({ block, number }) => {
    const label = `Block ${block} Lot ${number}`;
    const lot = lots.find((l) => l.block === block && l.number.toUpperCase() === number);
    if (lot) {
      const kind = lot.propertyId ? 'offered as house and lot (quote the listing price, see ESTATE LOTS)' : 'bare lot (its total is in ESTATE LOTS)';
      return `- ${label}: on record, status ${lot.status}, ${lot.areaSqm ? `${lot.areaSqm} sqm` : 'area not published'}, ${kind}. State exactly this status.`;
    }
    const inBlock = lots
      .filter((l) => l.block === block)
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }))
      .map((l) => `Lot ${l.number}`);
    const nearby = inBlock.length ? `the lots on record in Block ${block} are ${inBlock.join(', ')}` : `no lot in Block ${block} is on record`;
    return `- ${label}: NOT ON RECORD. It is not one of the estate lots on Philview; tell the customer exactly that (this IS the answer, not missing information), and that ${nearby}.`;
  });
  return lines.length ? `LOT(S) THE CUSTOMER NAMED:\n${[...new Set(lines)].join('\n')}` : '';
}

// ── Assembly ─────────────────────────────────────────────────────────────────────────────────────

export async function buildPhilipContext(input: BuildContextInput): Promise<PhilipContext> {
  const { publicFacts, message, history, now } = input;
  const todayIso = manilaDateIso(now);
  const catalogue = publicFacts.catalogue.state === 'loaded' ? publicFacts.catalogue.data : [];
  const focus = resolveFocusProperties(catalogue, message, history, input.appStatePropertyId);
  const retrieval = retrievePassages(buildRetrievalQuery(message, history), {
    isQuestion: isQuestion(message),
    focusResolved: focus.length > 0,
  });

  const { access, uid } = accountAccessFor(input.identity);
  const need = input.loadAllAccount ? new Set(ACCOUNT_SECTIONS) : detectAccountNeed(message, history);
  const account = await loadAccountFacts(input.data, access, uid, need);

  const asOf =
    publicFacts.catalogue.state === 'loaded' && publicFacts.catalogue.stale
      ? publicFacts.catalogue.asOfMs
      : publicFacts.lots.state === 'loaded' && publicFacts.lots.stale
        ? publicFacts.lots.asOfMs
        : null;
  const staleStamp = asOf === null ? '' : ` (as of ${manilaClock(asOf)} Philippine time)`;

  const card = buildCompanyCard();
  const listings = formatCatalogue(publicFacts, focus, staleStamp);
  const lots = formatLots(publicFacts, staleStamp);
  const venues = formatVenues(publicFacts);
  const focusLine = [
    focus.length
      ? `LISTING(S) THIS CONVERSATION IS ABOUT: ${focus.map((p) => `${p.name} (price ${priceText(p)}, status ${p.status ?? 'not recorded'})`).join('; ')}.`
      : '',
    namedLotsLine(publicFacts, message),
  ].filter(Boolean).join('\n');
  const accountText = formatAccount(account, todayIso);
  const photoMatch = validatePhotoMatch(input.photoMatch, publicFacts.catalogue);
  const photoLine = photoMatch ? formatPhotoMatchFact(photoMatch) : '';
  const uiGuide = input.clientPlatform ? customerGuideKnowledge(message, input.clientPlatform, history, input.currentPage) : '';
  const fixed = [card, listings, lots, venues, focusLine, photoLine, uiGuide, accountText].filter(Boolean).join('\n\n');
  const knowledgeBudget = Math.max(1_500, Math.min(KNOWLEDGE_CHARS, FACTS_CHARS - fixed.length - 200));
  const knowledge = formatKnowledge(retrieval.passages, knowledgeBudget);

  const text = [
    'FACTS (current records — answer from these first):',
    card,
    listings,
    lots,
    venues,
    focusLine,
    photoLine,
    uiGuide,
    knowledge.text,
    accountText,
  ].filter(Boolean).join('\n\n');

  const accountLabels = Object.fromEntries(
    (Object.keys(account.sections) as AccountSectionName[]).map((name) => [name, label(account.sections[name])])
  ) as Record<AccountSectionName, SectionLabel>;

  return {
    text,
    focus,
    retrieval: {
      confident: retrieval.confident,
      topScore: retrieval.topScore,
      passageIds: knowledge.ids,
      top: retrieval.passages[0]?.passage ?? null,
    },
    sections: {
      catalogue: publicFacts.catalogue.state === 'loaded' ? (publicFacts.catalogue.data.length ? 'LOADED' : 'NONE ON RECORD') : 'COULD NOT CHECK',
      lots: publicFacts.lots.state === 'loaded' ? (publicFacts.lots.data.length ? 'LOADED' : 'NONE ON RECORD') : 'COULD NOT CHECK',
      account: accountLabels,
      accountAccess: access,
    },
    publicFacts,
    account,
    companyIntent: companyIntent(message),
    staleStamp,
    photoMatch,
  };
}
