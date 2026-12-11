/**
 * Deterministic readings of what the CUSTOMER said (never of what the model says about it). Used by
 * the guards (G1's escalation veto, G2's false-denial repair) and the degraded composer. English and
 * Filipino/Taglish.
 */
import { normalizeText } from './text';

const clean = (text: string) => normalizeText(text).replace(/\s+/g, ' ').trim();

const QUESTION_LEAD =
  /^(?:(?:hi|hello|hey|good (?:morning|afternoon|evening)|excuse me|po|ok|okay|so|and|also|um|uh)[,!.\s]+)*(?:what|whats|what's|which|who|whom|whose|where|when|why|how|is|are|am|was|were|can|could|do|does|did|may|might|will|would|should|shall|have|has|any|ano|anong|saan|nasaan|magkano|paano|ilan|kailan|sino|sinong|bakit|may|meron|pwede|puwede|pede|totoo)\b/;

/** A question: a '?' or a leading wh-/auxiliary/Tagalog question word. */
export function isQuestion(message: string): boolean {
  return message.includes('?') || QUESTION_LEAD.test(clean(message));
}

const PERSON =
  '(?:a |an |the |your |our |one of your |some(?:one|body) (?:from |in |at )?(?:the |your )?|any(?:one|body) (?:from |in )?(?:the |your )?)?(?:real |live |actual |human )?(?:person|people|human|agent|agents|broker|brokers|accountant|accountants|accounting(?: team)?|marketing(?: team| coordinator)?|staff|representative|rep|sales(?: team| agent| person)?|salesperson|team|someone|somebody|anyone|manager|customer service|ahente|tao)';

/**
 * The customer asks for a person. A verb-plus-person PATTERN, not a phrase list (red team: "Can I
 * speak to an accountant about my payment?" missed the old list and was demoted), plus Filipino.
 */
const HUMAN_REQUEST_PATTERNS: RegExp[] = [
  new RegExp(`\\b(?:talk|speak|chat|connect|get in touch|be in touch|communicate)(?:ing)?\\s+(?:me\\s+)?(?:to|with)\\s+${PERSON}\\b`),
  new RegExp(`\\b(?:connect|transfer|forward|escalate|refer|pass|send)\\s+(?:me|this|that|it|my (?:question|concern|request|inquiry))\\s+(?:on\\s+)?(?:to|with)\\s+${PERSON}\\b`),
  // "Is there someone I can talk to?", "a broker I could speak with"
  /\b(?:someone|somebody|anyone|anybody|a person|a human|an agent|a broker|an accountant|a representative)\s+(?:that\s+|who\s+)?(?:i|we)\s+(?:can|could|may)\s+(?:talk|speak|chat)\b/,
  // "Can I request a call from a broker?", "Could a broker get back to me?"
  /\b(?:request|get|have|arrange|schedule)\s+a\s+call(?:back)?\b/,
  /\b(?:a broker|an agent|an accountant|someone|somebody|your team|the team|a person|staff)\s+(?:to\s+)?(?:get back|reach out|follow up)\b/,
  /\b(?:call|text|contact|email|reach|message)\s+me\b/,
  /\b(?:have|get|let|ask)\s+(?:someone|somebody|a broker|an agent|an accountant|your team|the team|a person|staff)\s+(?:to\s+)?(?:call|contact|reach|email|text|help|assist|get back)/,
  /\b(?:someone|somebody|a person|an agent|a broker|an accountant)\s+(?:to\s+)?(?:call|contact|reach|help|assist)\s+me\b/,
  /\b(?:real|live|actual) (?:person|human|agent)\b/,
  /\bhuman agent\b|\bcustomer service representative\b/,
  // Filipino / Taglish
  /\b(?:maka|ma)?(?:usap|kausap|kausapin)\b/,
  /\bpakausap\b|\bpaki ?usap\b/,
  /\b(?:tumawag|tawagan|tawagin|magpatawag|patawag|pa-tawag)\b/,
  /\b(?:makipag-?usap|makipagusap|makikipag-?usap)\b/,
  /\b(?:ipasa|ipapasa|pakipasa|paki-?forward|paki-?konek|ikonek|i-?connect)\b/,
  /\btao po\b|\bmay tao\b/,
  /\b(?:gusto|nais) ko (?:pong |po )?(?:makausap|kausapin|makipag-?usap)\b/,
];

export function explicitHumanRequest(message: string): boolean {
  const text = clean(message);
  return HUMAN_REQUEST_PATTERNS.some((re) => re.test(text));
}

/**
 * The customer asks for something only staff can decide or do (red team: "Can you reserve Tierra
 * Vista for me?" is not an information gap). Escalation is legitimate for these.
 */
/**
 * The customer asks to SEND AN INQUIRY (team QA 2026-10-25: "I'd like to send an inquiry about Villa Hasen"
 * was answered with a consultation booking). Since 2026-10-24 an inquiry exists only through Philip, so
 * this is an explicit request for the hand-off, not for a meeting.
 */
const INQUIRY_REQUEST_PATTERNS: RegExp[] = [
  /\b(?:send|make|file|submit|create|open|raise|leave|put in|log)\s+(?:an?\s+|my\s+)?(?:new\s+)?(?:inquiry|enquiry|question|concern)\b/,
  /\b(?:inquire|enquire|inquiry|enquiry)\s+(?:about|regarding|on|for|re|tungkol)\b/,
  /\b(?:ask|tell)\s+(?:the|your|a)\s+(?:team|broker|brokers|accountant|accountants|accounting(?: team)?|marketing(?: team)?|staff)\b/,
  /\b(?:pass|forward|send)\s+(?:my|this|the)\s+(?:question|inquiry|enquiry|concern)\b/,
  /\bmag-?inquire\b|\bmag-?inquiry\b|\bmagpadala ng (?:inquiry|tanong)\b/,
];

export function explicitInquiryRequest(message: string): boolean {
  const text = clean(message);
  return INQUIRY_REQUEST_PATTERNS.some((re) => re.test(text)) && !meetingRequested(text);
}

/** A request to arrange a meeting, not a question merely mentioning an appointment or a date. */
export function meetingRequested(message: string): boolean {
  return clean(message).split(/[.!?;]|\b(?:but|pero)\b/).some(clause => {
    if (/\b(?:don't|dont|do not|not|no need to|never|huwag|wag|ayaw)\b[^.!?]*\b(?:book|schedule|meet|visit|appointment|consultation|viewing)\b/.test(clause)) return false;
    return /\b(?:book|schedule|arrange|set up|request|make)\b[^.!?]{0,45}\b(?:appointment|meeting|consultation|viewing|visit|tripping|site tour|call)\b/.test(clause)
      || /^\s*(?:(?:please|pls|paki)\s+)?(?:book|schedule)\s+(?:me\b|us\b|an?\b|one\b|it\b|for\b|tomorrow\b|today\b)/.test(clause)
      || /\b(?:i|we)(?:\s+(?:want|need|would like)|'d like)\s+(?:to\s+)?(?:an?\s+)?(?:appointment|meeting|consultation|viewing|visit|meet|book|schedule)\b/.test(clause)
      || /\b(?:can|could|may|would)\s+(?:i|we|you)\s+(?:please\s+)?(?:meet|visit|book|schedule)\b/.test(clause)
      || /\b(?:let's|lets|let us)\s+(?:meet|visit|book|schedule)\b/.test(clause)
      || /\b(?:magpa-?schedule|magpa-?book|makipagkita)\b/.test(clause);
  });
}

/** Explicit cancellation, rather than a cancellation-fee or how-to question. Mirrors Android. */
export function cancellationRequested(message: string): boolean {
  return /^\s*(?:(?:please|pls|can you|could you|paki)\s+)?cancel\b.{0,45}\bappointment\b|\b(?:i|we)\s+(?:want|need|would like)\s+to\s+cancel\b.{0,45}\bappointment\b/.test(clean(message));
}

const SLOT_MENTION =
  /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b(?:today|tomorrow|bukas|next week|monday|tuesday|wednesday|thursday|friday|lunes|martes|miyerkules|huwebes|biyernes)\b/;

/** The customer names a day or a time, the answer to a booking question. */
export function mentionsSlot(message: string): boolean {
  return SLOT_MENTION.test(clean(message));
}

/** An assistant turn that offered a booking, or asked for its day or time. */
export function offeredBooking(assistantText: string): boolean {
  const text = clean(assistantText);
  return (
    /\b(?:book|schedule|set up|arrange)\b[^.?!]*\b(?:appointment|consultation|viewing|meeting|visit|tripping)\b/.test(text) ||
    /\b(?:what|which) (?:day|date|time)\b|\bbooking form\b/.test(text)
  );
}

export function staffDecisionRequest(message: string): boolean {
  const text = clean(message);
  return (
    /\b(?:reserve|reservation|hold|approve|approval|refund|waive|discount me|cancel my (?:reservation|purchase|contract)|change my contract|restructure|extend my|pa-?reserve|ireserba|magpareserba)\b/.test(text) &&
    /\b(?:can you|could you|please|pls|i want|i'd like|i would like|help me|for me|ko|pa|paki|pwede)\b/.test(text)
  );
}

const AFFIRMATIVE = /^(?:yes|yeah|yep|yup|sure|ok|okay|okey|oo|opo|sige|go ahead|please|please do|do it|alright|all right|of course|i'd like that|that would be great|sounds good|tama)\b/;

export function isAffirmative(message: string): boolean {
  return AFFIRMATIVE.test(clean(message));
}

const ACCEPTS_OFFER =
  /^(?:pwede|puwede|pede|puede|can you|could you|would you|will you|kindly|paki|pls|plz|cge|ge|geh|go)\b|\b(?:send|pass|forward|do) (?:it|this|that|so)\b|\bplease do\b|\bthat would (?:help|be (?:great|good|nice))\b/;

/**
 * An answer to an offer Philip just made that accepts it, including the question-shaped ones
 * ("Pwede po.", "Can you do that?"): without these the veto repeats the same offer for ever.
 */
export function acceptsOffer(message: string): boolean {
  const text = clean(message);
  return AFFIRMATIVE.test(text) || ACCEPTS_OFFER.test(text);
}

/** An assistant turn that offered to pass something to the team (G1's worded offer, or the model's own). */
export function offeredHandOff(assistantText: string): boolean {
  const text = clean(assistantText);
  return (
    /\b(?:pass|forward|send|connect|refer|escalate|share|hand)\b[^.?!]*\b(?:team|broker|accountant|accounting|marketing|staff|someone|agent|them)\b/.test(text) ||
    /\b(?:have|get|ask)\s+(?:a|an|our|the|someone|somebody)\b[^.?!]*\b(?:broker|accountant|team|agent|staff|someone)\b[^.?!]*\b(?:reach out|contact|call|get back|follow up)/.test(text)
  );
}

/** An assistant turn that asked the one triage question about a problem. */
export function askedTriageQuestion(assistantText: string): boolean {
  const text = clean(assistantText);
  return (
    text.includes('?') &&
    /\b(?:how long|since when|when did (?:it|this)|how (?:severe|bad|much is it|much was)|happened before|first time|what (?:exactly )?happened|can you (?:describe|tell me more)|which (?:charge|payment|appointment))\b/.test(text)
  );
}

/** The customer reports a problem (used with askedTriageQuestion: a triaged problem may escalate). */
export function reportsProblem(message: string): boolean {
  return /\b(?:wrong|incorrect|error|issue|problem|not working|doesn'?t work|broken|complain|complaint|dispute|charge|overcharged|missing|never (?:received|got)|mali|sira|reklamo|problema|ayaw)\b/.test(
    clean(message)
  );
}

/** A lot/land question (G2 never fires on these: a lot is not a listing). */
export function mentionsLotTerms(message: string): boolean {
  return /\b(?:lot|lots|lote|lupa|parcel|parcels|sqm|square met(?:er|re)s?|per square)\b/.test(clean(message));
}

export function asksPrice(message: string): boolean {
  return /\b(?:price|prices|pricing|cost|costs|how much|magkano|presyo|halaga|worth|value)\b/.test(clean(message));
}

/**
 * The amount asked about is NOT the listing's price (a reservation fee, a down payment, a monthly
 * amortization, dues, taxes...). "How much is the reservation fee for Tierra Vista?" asks a price and
 * names a listing, and must never be answered with the house price.
 */
export function asksOtherAmount(message: string): boolean {
  return /\b(?:reservation|reserve|down ?payment|downpayment|dp|deposit|monthly|amortization|amortisation|hulog|hulugan|installments?|fees?|dues|tax|taxes|interest|rate|rates|discounts?|commission|closing|transfer|association|hoa|equity|penalty|penalties|loan|financing|pag-?ibig|bank|per sqm|per square|balance|bayad|bayarin)\b/.test(
    clean(message)
  );
}

export function asksAvailability(message: string): boolean {
  return /\b(?:available|availability|sold|reserved|still (?:open|for sale)|for sale|meron pa|bakante|status)\b/.test(clean(message));
}

/** A question about the company itself (a Tier-0 intent: answerable from the company card). */
export function companyIntent(message: string): boolean {
  // A general offerings question often names only "you", not PMDI. Keep it grounded
  // in the same company card on both routes, including the model-failure path (SQ-08).
  if (/\bwhat (?:products |properties |developments )?(?:do you|does (?:philstar|pmdi)) (?:sell|offer|develop)\b/.test(clean(message))) return true;
  return /\b(?:philstar|pmdi|philview|your company|the company|about (?:you|your company|the company|philstar|pmdi)|who are you|who owns|sino kayo|tungkol sa inyo|founded|founder|history|mission|vision|your office|offices|opisina|hotline|contact (?:number|details)|business hours|office hours)\b/.test(
    clean(message)
  );
}
