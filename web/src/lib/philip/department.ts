/**
 * Which PMDI team a hand-off goes to, decided in CODE from what the customer said (Bench, 2026-10-04:
 * "Why would a broker be involved in something financial and not an accountant?"). The model used to
 * choose, and the default was broker, so "my monthly amortization" reached the broker team.
 *
 * Scope §4.3 routing: financial, quotation, balance and payment-record concerns -> accountant; venues
 * and events -> marketing; residential, commercial and industrial property concerns -> broker. The
 * money words follow the teams the not-published passages already name (corpus.ts): down payment,
 * loan terms, Pag-IBIG/bank financing and payment channels are accounting; the reservation fee, HOA
 * dues, turnover and promos are the broker's.
 */
import type { Department } from './compose';

const MONEY =
  /\b(?:financ(?:e|es|ial|ials|ing)|pay|paying|payment|payments|paid|balances?|owe|owed|outstanding|amortization|amortisation|installments?|instalments?|monthly due|down ?payment|downpayment|dp|quotations?|quotes?|refunds?|statement of account|soa|receipts?|loan|loans|bank|banks|pag-?ibig|interest|penalt(?:y|ies)|charged|billing|bills?|debt|credit|transactions?|ledger|bayad|bayaran|babayaran|bayarin|binayaran|nabayaran|magbayad|hulog|hulugan|utang|singil|kulang)\b/i;
const VENUE = /\b(?:venues?|events?|function hall|clubhouse|club house|party|parties|birthday|wedding|reception|seminar|hall rental|rent the hall)\b/i;
const PROPERTY =
  /\b(?:propert(?:y|ies)|house|houses|home|homes|lot|lots|unit|units|residential|commercial|industrial|viewing|tripping|site visit|reservation fee|hoa|turnover|promos?|available|availability|model house)\b/i;

/** Naming the team is a topic ("I want to talk to a broker"); the subject still outranks it. */
const TEAM_ACCOUNTANT = /\b(?:accountants?|accounting)\b/i;
const TEAM_MARKETING = /\b(?:marketing|marketing coordinator)\b/i;
const TEAM_BROKER = /\b(?:brokers?|agents?|ahente|sales (?:team|agent|person))\b/i;

/** The team for one text, or null when it names none. Money outranks a property name in the same sentence. */
function departmentOf(text: string): Department | null {
  if (MONEY.test(text)) return 'accountant';
  if (VENUE.test(text)) return 'marketing';
  if (TEAM_ACCOUNTANT.test(text)) return 'accountant';
  if (TEAM_MARKETING.test(text)) return 'marketing';
  if (TEAM_BROKER.test(text)) return 'broker';
  if (PROPERTY.test(text)) return 'broker';
  return null;
}

/** The text names a SUBJECT (money, venue or property), not just a team: "talk to a broker" names none. */
export const namesSubject = (text: string): boolean => MONEY.test(text) || VENUE.test(text) || PROPERTY.test(text);

/**
 * `userTexts` newest first (the current message, then earlier user turns). The newest turn that names
 * a topic decides, so a bare "yes" inherits the question it answers.
 */
export function departmentForTopic(userTexts: readonly string[]): Department | null {
  for (const text of userTexts) {
    const department = departmentOf(text);
    if (department) return department;
  }
  return null;
}

const CONSULTATION_FOR: Record<Department, string> = {
  accountant: 'Payment/Balance Consultation',
  marketing: 'Venues & Events Consultation',
  broker: 'Residential Consultation',
};
const CONSULTATION_TYPES = new Set([
  'Payment/Balance Consultation',
  'Residential Consultation',
  'Industrial Consultation',
  'Commercial Consultation',
  'Venues & Events Consultation',
  'Consultation',
]);

interface RoutableAction {
  type: string;
  name?: string;
  payload?: Record<string, unknown>;
}

/**
 * Sets the team on every hand-off the model emitted: `escalate_inquiry.department`, and the type of a
 * consultation booking (both clients map the type to the team). A property viewing is never retyped,
 * and with no topic in the conversation the model's choice stands (broker when it gave none).
 */
export function routeActionsByTopic<A extends RoutableAction>(actions: readonly A[], userTextsNewestFirst: readonly string[]): A[] {
  const topic = departmentForTopic(userTextsNewestFirst);
  return actions.map((action) => {
    if (action.type !== 'client') return action;
    if (action.name === 'escalate_inquiry') {
      const given = action.payload?.department;
      const modelChoice: Department = given === 'accountant' || given === 'marketing' ? given : 'broker';
      return { ...action, payload: { ...action.payload, department: topic ?? modelChoice } };
    }
    if (action.name === 'schedule_appointment' && topic) {
      const type = typeof action.payload?.type === 'string' ? action.payload.type : '';
      const isConsultation = type === '' ? !action.payload?.propertyId && !action.payload?.propertyName : CONSULTATION_TYPES.has(type);
      if (!isConsultation) return action;
      // A broker topic keeps a Commercial/Industrial consultation the model chose for a property.
      if (topic === 'broker' && /^(Residential|Commercial|Industrial) Consultation$/.test(type)) return action;
      return { ...action, payload: { ...action.payload, type: CONSULTATION_FOR[topic] } };
    }
    return action;
  });
}
