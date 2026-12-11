/**
 * The answer when the model cannot be used (no API key, the provider failed, every call came back
 * empty). Still truthful, still marked `degraded: true` by the route.
 *
 * Order:
 * 1. A QUESTION about a named listing's price or status gets that listing's line.
 * 2. Any other QUESTION the records answer (the customer's own account, a listing's details, lots,
 *    the catalogue) gets that answer with no action, even when the router matched a word in it.
 * 3. A show-command about the customer's own record gets the record plus only a page-opening action.
 * 4. Otherwise the route's keyword router when it chose an action: "book a viewing" still opens the
 *    form, and a request for a person ALWAYS reaches it (1 to 3 skip an explicit human request), so
 *    it keeps its escalate_inquiry.
 * 5. With no router action: the listing line, the records, the company card, the top confident
 *    passage (only for a question or an ask for information), and last the router's own text.
 */
import { composeCompanySummary, composeContactLine, composePassageSummary, composePriceLine } from './compose';
import { namedLotRefs, type PhilipContext } from './context';
import { CATALOGUE_FULL_CARDS_MAX, LOTS_LIST_MAX } from './config';
import type { CatalogueProperty } from './dataSource';
import { asksOwnRecord, recordSectionsFor, composeAccountAnswer, composeCatalogueAnswer, composeListingDetail, composeLotAnswer } from './degradedFacts';

const SHOW_COMMAND = /^(?:show|open|view|check|see|display|pakita|ipakita)\b/;
import { findPropertiesInText } from './facts';
import { manilaDateIso } from './time';
import { OPEN_REQUEST, applyPhilipGuards, bookingInvited, guardActionClaims, sanitizeReplyForClients, type GuardAction } from './guards';
import type { ChatTurn } from './history';
import { acceptsOffer, offeredHandOff, asksAvailability, asksOtherAmount, asksPrice, explicitHumanRequest, isQuestion, mentionsLotTerms } from './intents';

const ASKS_FOR_INFO = /\b(?:tell me|explain|describe|info(?:rmation)? (?:on|about)|i want to know|gusto kong malaman|sabihin mo)\b/i;

export interface DegradedInput<A extends GuardAction> {
  ctx: PhilipContext | null;
  message: string;
  history?: ChatTurn[];
  now?: Date;
  /** The route's keyword router result, with its reply already resolved to text. */
  router: { reply: string; actions: A[] };
}

/** The customer's records, a named listing's details, a named or general lot question, the catalogue. */
export function answerFromRecords(
  ctx: PhilipContext,
  message: string,
  named: CatalogueProperty[],
  property: CatalogueProperty | null,
  aboutListing: boolean,
  now: Date = new Date()
): { reply: string; source: string } | null {
  const account = composeAccountAnswer(message, ctx.account, recordSectionsFor(message), manilaDateIso(now));
  if (account) return { reply: account, source: 'account' };
  if (named.length === 1 && property && aboutListing) {
    return { reply: composeListingDetail(property, message, ctx.staleStamp), source: 'listing-detail' };
  }
  const catalogue = ctx.publicFacts.catalogue.state === 'loaded' ? ctx.publicFacts.catalogue.data : [];
  const lots = ctx.publicFacts.lots.state === 'loaded' ? ctx.publicFacts.lots.data : [];
  if (named.length === 0 && (mentionsLotTerms(message) || namedLotRefs(message).length)) {
    const lot = composeLotAnswer(message, lots, catalogue, lots.length > 0 && lots.length <= LOTS_LIST_MAX);
    if (lot) return { reply: lot, source: 'lots' };
  }
  if (named.length === 0) {
    const all = composeCatalogueAnswer(message, catalogue, catalogue.length > 0 && catalogue.length <= CATALOGUE_FULL_CARDS_MAX, ctx.staleStamp);
    if (all) return { reply: all, source: 'catalogue' };
  }
  return null;
}

/** The router's catch-all "open the properties list", with no filter: web's action or Android's navigation. */
function isBareBrowse(actions: GuardAction[]): boolean {
  if (actions.length !== 1) return false;
  const [a] = actions;
  if (a.type === 'navigate') return a.target === 'properties';
  return a.type === 'client' && a.name === 'filter_properties' && Object.keys(a.payload ?? {}).length === 0;
}

const PAGE_OPENERS = new Set(['show_company_details', 'show_balance', 'show_responses', 'show_property', 'filter_properties']);
const HOW_TO = /^(?:how|paano)\b/i;
/** Someone else's personal data: refused in words, whichever keyword the message also trips. */
const OTHER_PEOPLES_DATA = /\b(?:other|another) (?:customers?|clients?|buyers?)\b/i;
const NO_OTHER_CUSTOMER_DATA = "I can't share other customers' details. I can only help with your own account.";

/**
 * The model path's G6 for the keyword router: a QUESTION is answered, not sent to a page, unless it
 * asks to be taken there, and "how do I book" asks how rather than for the form. A booking about a
 * named listing keeps the listing, which the substring router cannot read.
 */
function routerActionsFor<A extends GuardAction>(actions: A[], message: string, property: CatalogueProperty | null): A[] {
  const asked = !isQuestion(message) || OPEN_REQUEST.test(message);
  return actions
    .filter((a) => {
      if (a.type === 'client' && a.name === 'schedule_appointment') return !HOW_TO.test(message.trim());
      return asked || !(a.type === 'navigate' || (a.type === 'client' && PAGE_OPENERS.has(a.name ?? '')));
    })
    .map((a) => (a.type === 'client' && a.name === 'schedule_appointment' && property ? { ...a, payload: { ...a.payload, propertyName: property.name } } : a));
}

function composeDegradedCore<A extends GuardAction>(input: DegradedInput<A>): { reply: string; actions: A[]; source: string } {
  const { ctx, message } = input;
  if (OTHER_PEOPLES_DATA.test(message)) return { reply: NO_OTHER_CUSTOMER_DATA, actions: [], source: 'privacy' };
  const catalogue = ctx && ctx.publicFacts.catalogue.state === 'loaded' ? ctx.publicFacts.catalogue.data : [];
  const named = ctx ? findPropertiesInText(message, catalogue) : [];
  const property = !ctx ? null : named.length === 1 ? named[0] : named.length === 0 && ctx.focus.length === 1 ? ctx.focus[0] : null;
  // A fee, a down payment or a monthly amount is not the listing's price, and a lot is not a listing.
  const aboutListing = property !== null && !asksOtherAmount(message) && !mentionsLotTerms(message);
  const router = { ...input.router, actions: routerActionsFor(input.router.actions, message, property) };
  // The one case where the Facts beat the keyword router's action: a QUESTION about a listing's price
  // or status. The router is substring-based, so "What is the price of the Tierra Vista property?"
  // would otherwise open the properties list instead of giving the price.
  if (ctx && property && aboutListing && isQuestion(message) && !explicitHumanRequest(message) && (asksPrice(message) || asksAvailability(message))) {
    return { reply: composePriceLine(property, ctx.staleStamp), actions: [], source: 'listing' };
  }
  // A QUESTION the records answer beats the router too (2026-10-06, credits out): "what is my
  // balance", "which lots are available", "what's the cheapest house" got "I can help with that.",
  // a passage or a spurious filter action.
  if (ctx && isQuestion(message) && !explicitHumanRequest(message)) {
    const fromRecords = answerFromRecords(ctx, message, named, property, aboutListing, input.now);
    if (fromRecords) return { ...fromRecords, actions: [] };
  }
  // "Show me my payment schedule": the router read "schedule" and opened the appointment form. A
  // command about the customer's own record gets the record, plus only a page-opening action.
  if (ctx && SHOW_COMMAND.test(message.trim().toLowerCase()) && asksOwnRecord(message)) {
    const account = composeAccountAnswer(message, ctx.account, recordSectionsFor(message), manilaDateIso(input.now ?? new Date()));
    if (account) {
      const opensPage = router.actions.filter((a) => a.type === 'navigate' || (a.type === 'client' && (a.name === 'show_balance' || a.name === 'show_responses')));
      return { reply: account, actions: opensPage, source: 'account' };
    }
  }
  // A QUESTION about a site feature beats a bare browse action (2026-10-29 eval, G075): "Can I search
  // for a property using a photo?" matched "property" and opened the list instead of explaining it.
  if (ctx && isBareBrowse(router.actions) && isQuestion(message) && ctx.retrieval.confident && ctx.retrieval.top?.id.startsWith('platform:')) {
    return { reply: sanitizeReplyForClients(composePassageSummary(ctx.retrieval.top), false), actions: [], source: 'passage' };
  }
  if (router.actions.length > 0) {
    return { reply: sanitizeReplyForClients(router.reply, true), actions: router.actions, source: 'router-action' };
  }
  if (ctx) {
    if (property && aboutListing && (asksPrice(message) || asksAvailability(message))) {
      return { reply: composePriceLine(property, ctx.staleStamp), actions: [], source: 'listing' };
    }
    const fromRecords = answerFromRecords(ctx, message, named, property, aboutListing, input.now);
    if (fromRecords) return { ...fromRecords, actions: [] };
    // A specific passage (office hours, the mission) before the general company card.
    // Only a question or an ask for information gets a passage: a statement such as the answer to a
    // triage question ("since last week, 5,000 pesos") matched the company story on "since" (Q78).
    // A site-help passage is about the customer's own screens, never about PMDI's phone or address.
    if (ctx.retrieval.confident && ctx.retrieval.top && !ctx.retrieval.top.id.startsWith('site:') && (isQuestion(message) || ASKS_FOR_INFO.test(message))) {
      return { reply: sanitizeReplyForClients(composePassageSummary(ctx.retrieval.top), false), actions: [], source: 'passage' };
    }
    if (ctx.companyIntent) {
      return { reply: `${composeCompanySummary()} ${composeContactLine()}`, actions: [], source: 'company-card' };
    }
  }
  // The router's text without its action must not promise one (red team: "Opening Frequently Asked
  // Questions." on Android, whose capabilities filter faqs out).
  return { reply: sanitizeReplyForClients(guardActionClaims(router.reply, []).reply, false), actions: [], source: 'router-text' };
}

/** Basic-mode hand-offs/bookings observe the same action guards; composed record answers stay intact. */
export function composeDegradedAnswer<A extends GuardAction>(input: DegradedInput<A>): { reply: string; actions: A[]; source: string } {
  const composed = composeDegradedCore(input);
  const previous = [...(input.history ?? [])].reverse().find(t => t.role === 'assistant');
  const acceptedHandOff = previous && offeredHandOff(previous.content) && acceptsOffer(input.message);
  if (!acceptedHandOff && !composed.actions.some(a => a.type === 'client' && (a.name === 'schedule_appointment' || a.name === 'escalate_inquiry'))) return composed;
  if (!input.ctx) {
    const actions = composed.actions.filter(a => !(a.type === 'client' && a.name === 'schedule_appointment') || bookingInvited(input.message, input.history ?? []));
    return { ...composed, actions, reply: actions.length === composed.actions.length ? composed.reply : sanitizeReplyForClients(guardActionClaims(composed.reply, actions).reply, actions.length > 0) };
  }
  const guarded = applyPhilipGuards({ reply: composed.reply, actions: composed.actions, message: input.message,
    history: input.history ?? [], ctx: input.ctx, now: input.now });
  return { reply: guarded.reply, actions: guarded.actions, source: composed.source + (guarded.hits.length ? ':guarded' : '') };
}
