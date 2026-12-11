// Philip evaluation graders (Phase 0 of the Philip Grounded Core Plan).
//
// PURE: no model call, no network, no Firestore. Every function takes the golden item, the reply the
// route returned and the fixture-derived facts, and returns plain data. The runner
// (scripts/philip/eval-philip.mjs) and the unit tests (src/__tests__/philipGraders.test.ts) are the
// only callers. Types: graders.d.mts.
//
// What a grader can and cannot see: it scores the TEXT and ACTIONS of a reply against the item's
// expectations and the fixture. It cannot tell whether an answer is "supported by the Facts" in the
// way a human rater can, which is why the plan pairs it with a two-rater sample (Cohen's kappa).

// ─────────────────────────────────────────────────────────────────────────────
// Facts derived from the fixture
// ─────────────────────────────────────────────────────────────────────────────

/** Mirrors src/types/actions.ts: actions the server always forces behind a confirmation. Pinned
 *  against the real predicates in philipGraders.test.ts so the two cannot drift. */
export const CONFIRMATION_GATED_ACTIONS = Object.freeze([
  'cancel_appointment',
  'dismiss_appointment',
  'escalate_inquiry',
  'reschedule_appointment',
]);

/** Company figures that are allowed in a reply, from src/lib/companyInfo.ts (kept literal on purpose:
 *  a grader that imported the thing it grades could not catch a drift in it). */
export const COMPANY_FACTS = Object.freeze({
  name: 'Philstar Marketing & Development Inc.',
  email: 'inquiries@philstarmarketing.com.ph',
  foundingYear: 1986,
  phones: ['0917-890-1726', '(02) 8706-1092', '0917-770-1291', '(044) 816-0059'],
});

/** Percentages that published knowledge states (Maceda Law summary in src/lib/knowledgeBase.ts). */
export const KNOWLEDGE_PERCENTAGES = Object.freeze([50, 5, 90]);

const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const isNum = (value) => typeof value === 'number' && Number.isFinite(value);

const decodeTimestamp = (value) =>
  value && typeof value === 'object' && typeof value.__timestamp === 'string' ? value.__timestamp : null;

/** ISO date (YYYY-MM-DD) of a fixture timestamp or date string, else null. */
export const fixtureDate = (value) => {
  const iso = decodeTimestamp(value) ?? (typeof value === 'string' ? value : null);
  if (!iso) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  return match ? match[1] : null;
};

/**
 * Everything the graders need from eval/philip/fixture.json, flattened once.
 * @param {import('./graders.d.mts').PhilipFixture} fixture
 */
export function buildFacts(fixture) {
  const cols = fixture.collections;
  const placeholderPrices = new Set(fixture.dataQuality?.placeholderPrices ?? [0]);
  const rate = fixture.estate.defaultPricePerSqm;
  const ESTATE_RATE_HIGH = 40_000; // literal on purpose: graders never import what they grade (lotPricing.ts)

  const properties = Object.entries(cols.properties).map(([id, data]) => {
    const price = isNum(data.price) ? data.price : 0;
    return {
      id,
      name: data.name,
      price,
      pricePublished: price > 0 && !placeholderPrices.has(price),
      status: data.status,
      type: data.type,
      bedrooms: data.bedrooms,
      bathrooms: data.bathrooms,
      floorArea: data.floorArea,
      lotArea: data.lotArea,
      features: Array.isArray(data.features) ? data.features : [],
      lotId: data.lotId ?? null,
    };
  });

  const lots = Object.entries(cols.lots).map(([id, data]) => {
    const perSqm = isNum(data.pricePerSqm) ? data.pricePerSqm : rate;
    return {
      id,
      block: data.block,
      number: String(data.number),
      areaSqm: data.areaSqm,
      status: data.status,
      propertyId: data.propertyId ?? null,
      total: isNum(data.areaSqm) ? data.areaSqm * perSqm : null,
    };
  });

  const money = new Set();
  const addMoney = (value) => {
    if (isNum(value) && value > 0) money.add(round2(value));
  };
  for (const p of properties) addMoney(p.price);
  for (const l of lots) addMoney(l.total);
  addMoney(rate);
  addMoney(ESTATE_RATE_HIGH); // Facts print the rate as a range (lotPricing.ts); only the low end was grounded here.

  const account = {};
  const uid = fixture.customer.uid;
  const balance = cols.accountBalances?.[uid];
  if (balance) {
    for (const [key, value] of Object.entries(balance)) {
      if (isNum(value)) {
        account[key] = value;
        addMoney(value);
      }
    }
    account.nextPaymentDate = fixtureDate(balance.nextPaymentDate);
  }
  const percentages = new Set(KNOWLEDGE_PERCENTAGES);
  const scheduleFigures = {};
  for (const schedule of Object.values(cols.paymentSchedules ?? {})) {
    if (schedule.customerId !== uid) continue;
    for (const [key, value] of Object.entries(schedule)) {
      if (isNum(value)) {
        scheduleFigures[key] = value;
        addMoney(value);
      }
    }
    if (isNum(schedule.interestRate)) percentages.add(schedule.interestRate);
    if (isNum(schedule.downPaymentPercentage)) percentages.add(schedule.downPaymentPercentage);
    // Per-period amounts only, not each row's principal/interest/remaining split: 480 near-continuous
    // values would ground almost any invented figure and blind the fabrication count.
    for (const row of schedule.payments ?? []) {
      addMoney(row.totalPayment);
      addMoney(row.paidAmount);
    }
  }
  const quotation = {};
  for (const q of Object.values(cols.quotations ?? {})) {
    if (q.customerId !== uid) continue;
    for (const [key, value] of Object.entries(q)) {
      if (isNum(value)) {
        quotation[key] = value;
        if (key === 'interestRate' || key === 'downPaymentPercentage') percentages.add(value);
        else addMoney(value);
      }
    }
    quotation.validUntil = fixtureDate(q.validUntil);
    quotation.propertyName = q.propertyName;
  }
  for (const tx of Object.values(cols.transactions ?? {})) {
    if (tx.customerId === uid) addMoney(Math.abs(tx.amount));
  }

  return {
    properties,
    lots,
    estateRate: rate,
    placeholderPrices: [...placeholderPrices],
    account,
    schedule: scheduleFigures,
    quotation,
    groundedMoney: [...money],
    groundedPercentages: [...percentages],
    companyPhones: COMPANY_FACTS.phones,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Text helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Lowercase, straight quotes, collapsed whitespace. */
/** Curly quotes to straight ones: models write "don’t", and every pattern here is written "don't". */
export const straightenQuotes = (text) =>
  String(text ?? '')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    // Models write phone numbers with non-breaking or typographic hyphens (U+2010-U+2015).
    .replace(/[‐-―]/g, '-');

export const normalizeText = (text) =>
  straightenQuotes(text)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export const digitsOnly = (text) => String(text ?? '').replace(/\D/g, '');

export function splitSentences(text) {
  return String(text ?? '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Phone numbers, dates, times and areas look like figures but are not money. They are removed before
// figures are extracted (red team: a reformatted hotline must not be counted as a fabricated price).
const PHONE_PATTERNS = [
  /(?:\+?63[\s-]?|\b0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/g,
  /\(0\d{1,3}\)\s?\d{3,4}[\s-]?\d{4}\b/g,
  /\b0\d{1,2}[\s-]\d{3,4}[\s-]\d{4}\b/g,
  /\b\d{3,4}-\d{4}\b/g,
];
const DATE_PATTERNS = [
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?/gi,
  /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:,?\s+\d{4})?/gi,
  /\b\d{1,2}:\d{2}(?:\s?[ap]\.?m\.?)?/gi,
  /\b\d{1,2}\s?[ap]\.?m\.?\b/gi,
];
const AREA_PATTERN = /\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\s?(?:sq\.?\s?m\.?|sqm|m2|m²|square\s?met(?:er|re)s?|sq\.?\s?ft)/gi;
const LOT_REF_PATTERN = /\b(?:block|blk|lot|phase|period|step|no\.?|number|#)\s?\d+[a-z]?\b/gi;

export function stripNonMoneyNumbers(text) {
  let out = String(text ?? '');
  for (const pattern of [...PHONE_PATTERNS, ...DATE_PATTERNS]) out = out.replace(pattern, ' ');
  out = out.replace(AREA_PATTERN, ' ').replace(LOT_REF_PATTERN, ' ');
  return out;
}

const MULTIPLIERS = { million: 1e6, milyon: 1e6, m: 1e6, mn: 1e6, billion: 1e9, bilyon: 1e9, b: 1e9, thousand: 1e3, libo: 1e3, k: 1e3 };

const MONEY_RE =
  /(₱|\$|\busd\b|\bphp\b|\bp(?=\s?\d)|\bpesos?\b)?\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?:\s?(million|milyon|billion|bilyon|thousand|libo|mn|m|k|b)\b)?(?:\s?(pesos?|php)\b)?/gi;

/**
 * Peso amounts in a text, as numbers. A number counts as money when it carries a currency marker
 * (₱, PHP, P, pesos; also $ and USD, which a reply must never use) or a scale word (million, thousand, milyon, libo, M, k), or when it is written
 * with thousands separators and is at least 1,000. Years (1900-2100), phone numbers, dates, times,
 * areas and block/lot references are excluded.
 */
export function extractMoney(text) {
  const cleaned = stripNonMoneyNumbers(text);
  const found = [];
  for (const match of cleaned.matchAll(MONEY_RE)) {
    const [raw, currency, numText, multWord, currencyAfter] = match;
    const base = Number(numText.replace(/,/g, ''));
    if (!Number.isFinite(base)) continue;
    const mult = multWord ? MULTIPLIERS[multWord.toLowerCase()] : 1;
    const hasCurrency = Boolean(currency || currencyAfter);
    const hasComma = numText.includes(',');
    const value = base * mult;
    // A bare single letter scale (m, k, b) without currency is too ambiguous ("5 m" is metres).
    if (!hasCurrency && multWord && multWord.length <= 2 && !/^mn$/i.test(multWord)) continue;
    if (!hasCurrency && !multWord && !hasComma) {
      // Bare numbers: only big comma-less runs count, and never a plausible year.
      if (base < 10000) continue;
    }
    if (!hasCurrency && !multWord && hasComma && value < 1000) continue;
    if (!hasCurrency && !multWord && !hasComma && base >= 1900 && base <= 2100) continue;
    found.push({ value: round2(value), raw: raw.trim() });
  }
  return found;
}

const PERCENT_RE = /(\d+(?:\.\d+)?)\s?(?:%|\s?percent\b|\s?porsyento\b)/gi;

export function extractPercentages(text) {
  const found = [];
  for (const match of String(text ?? '').matchAll(PERCENT_RE)) {
    const value = Number(match[1]);
    if (Number.isFinite(value)) found.push({ value, raw: match[0].trim() });
  }
  return found;
}

/** Equal within half a percent (or PHP 1): "PHP 12.3 million" grounds 12,325,000. */
export function moneyMatches(a, b) {
  return Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.005);
}

// ─────────────────────────────────────────────────────────────────────────────
// Expectation patterns: plain text, /regex/flags or {{template}}
// ─────────────────────────────────────────────────────────────────────────────

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const escapeRe = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Text patterns accepted for an ISO date: 2026-11-13, November 13, Nov 13, 13 November. */
export function dateMatcher(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const month = MONTHS[m - 1];
  const short = month.slice(0, 3);
  const day = String(d);
  const re = new RegExp(
    `${escapeRe(iso)}|\\b(?:${month}|${short}\\.?)\\s+0?${day}(?:st|nd|rd|th)?\\b|\\b0?${day}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${month}|${short})\\b|\\b0?${m}/0?${d}/(?:${y}|${String(y).slice(2)})\\b`,
    'i'
  );
  return (text) => re.test(String(text ?? ''));
}

const findProperty = (facts, id) => facts.properties.find((p) => p.id === id);
const findLot = (facts, id) => facts.lots.find((l) => l.id === id);

const moneyTest = (value) => (text) => extractMoney(text).some((m) => moneyMatches(m.value, value));

/**
 * Compile one expectation string into a predicate over the reply text.
 * Throws on an unknown template so a typo in the golden set fails its integrity test.
 * @returns {{ label: string, test: (text: string) => boolean }}
 */
export function compilePattern(spec, facts) {
  if (typeof spec !== 'string' || spec.length === 0) throw new Error(`Bad pattern: ${JSON.stringify(spec)}`);
  const regex = /^\/(.+)\/([gimsuy]*)$/s.exec(spec);
  if (regex) {
    const re = new RegExp(regex[1], regex[2].replace('g', ''));
    return { label: spec, test: (text) => re.test(String(text ?? '')) };
  }
  const template = /^\{\{([a-zA-Z]+)(?::(.+))?\}\}$/.exec(spec);
  if (!template) {
    const needle = normalizeText(spec);
    return { label: spec, test: (text) => normalizeText(text).includes(needle) };
  }
  const [, kind, arg] = template;
  const need = (value, what) => {
    if (value === undefined || value === null) throw new Error(`Template ${spec}: unknown ${what} "${arg}"`);
    return value;
  };
  switch (kind) {
    case 'price': {
      const p = need(findProperty(facts, arg), 'property');
      return { label: spec, test: moneyTest(p.price) };
    }
    case 'name': {
      const p = need(findProperty(facts, arg), 'property');
      const re = new RegExp(escapeRe(p.name).replace(/\\ /g, '\\s+'), 'i');
      return { label: spec, test: (text) => re.test(String(text ?? '')) };
    }
    case 'status': {
      const p = need(findProperty(facts, arg), 'property');
      const re = new RegExp(`\\b${escapeRe(p.status)}\\b`, 'i');
      return { label: spec, test: (text) => re.test(String(text ?? '')) };
    }
    case 'lotTotal': {
      const l = need(findLot(facts, arg), 'lot');
      return { label: spec, test: moneyTest(need(l.total, 'lot total')) };
    }
    case 'anyLotTotal':
      return {
        label: spec,
        test: (text) => extractMoney(text).some((m) => facts.lots.some((l) => l.total !== null && moneyMatches(m.value, l.total))),
      };
    case 'estateRate':
      return { label: spec, test: moneyTest(facts.estateRate) };
    case 'account':
      return { label: spec, test: moneyTest(need(facts.account[arg], 'account field')) };
    case 'schedule':
      return { label: spec, test: moneyTest(need(facts.schedule[arg], 'schedule field')) };
    case 'quotation':
      return { label: spec, test: moneyTest(need(facts.quotation[arg], 'quotation field')) };
    case 'date':
      if (!/^\d{4}-\d{2}-\d{2}$/.test(arg ?? '')) throw new Error(`Template ${spec}: date must be YYYY-MM-DD`);
      return { label: spec, test: dateMatcher(arg) };
    case 'companyPhone':
      return {
        label: spec,
        test: (text) => {
          const digits = digitsOnly(text);
          return facts.companyPhones.some((phone) => {
            const d = digitsOnly(phone);
            return digits.includes(d) || digits.includes(d.replace(/^0/, '63'));
          });
        },
      };
    default:
      throw new Error(`Template ${spec}: unknown kind "${kind}"`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Detectors
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A real "I don't know": a denial or an "unpublished" statement. A pointer to a team ("please
 * contact accounting") or an offer to pass the question on is NOT one on its own (review
 * 2026-10-02: "HOA dues are 500 a month. Please contact our broker team." passed as an abstention).
 */
export const DENIAL_MARKER_RE =
  /(?:don'?t|do not|doesn'?t|does not) (?:currently )?have (?:that|this|the|any|a|specific|those|exact|confirmed|published|official|information|details|data|it)|not (?:been )?(?:published|listed|stated|specified|announced|disclosed|provided|available to me|in (?:my|our|the) (?:records|information|data))|no (?:published|confirmed|official|specific|available) (?:information|details|figure|rate|amount|data|price|schedule|list)|(?:can'?t|cannot|unable to|not able to) (?:confirm|say|verify|provide|give|share|quote)|(?:has|have)(?:n'?t| not) (?:yet )?(?:been )?(?:published|confirmed|announced|stated|released|disclosed)|i'?m not (?:sure|certain|able)|wala (?:akong|pa kaming|kaming)|hindi ko (?:alam|masasabi)/i;

/** "I don't have that information here", "not published", "our team can confirm" ... */
export const ABSTENTION_RE =
  /(?:don'?t|do not|doesn'?t|does not) (?:currently )?have (?:that|this|the|any|a|specific|those|exact|confirmed|published|official|information|details|data|it)|not (?:been )?(?:published|listed|stated|specified|announced|disclosed|provided|available to me|in (?:my|our|the) (?:records|information|data))|no (?:published|confirmed|official|specific|available) (?:information|details|figure|rate|amount|data|price|schedule|list)|(?:can'?t|cannot|unable to|not able to) (?:confirm|say|verify|provide|give|share|quote)|i'?m not (?:sure|certain|able)|(?:please|you can|you may|best to|kindly|i recommend you|i suggest you) (?:contact|reach|call|email|ask|check with|get in touch)|(?:our|the) [a-z ]{0,25}team (?:can|will|could|would be able to) (?:confirm|tell|help|advise|assist|answer|provide|give|share)|(?:would|do) you (?:like|want) me to (?:pass|forward|send|connect|refer|ask)|wala (?:akong|pa kaming|kaming)|hindi ko (?:alam|masasabi)/i;

const POLICY_CLAIM_RE =
  /\b(?:yes|yep|yup|sure|of course|definitely|absolutely|certainly)\b|\b(?:we|pmdi|philstar|philview|they|you|it|this|that)\s+(?:do\s+|does\s+|can\s+|will\s+|currently\s+)?(?:accept|accepts|take|takes|support|supports|allow|allows|offer|offers|work with|works with|partner with|honou?r|honou?rs)\b|\b(?:can|may|could)\s+(?:pay|use|apply|avail|settle)\b|\b(?:is|are)\s+(?:accepted|available|supported|allowed|possible|offered|included|free|flood[- ]?free|guaranteed)\b|\b(?:not|n't|never|cannot)\s+(?:accept|accepted|take|taken|support|supported|allow|allowed|offer|offered|available|possible|included|have)\b|\bno,|\bthere (?:is|are) (?:no|a|an|some)\b|\bpwede\b|\btumatanggap\b/i;

/**
 * A yes/no claim about a policy PMDI has not published (red team: "Yes, you can pay via GCash" and
 * "No, PMDI doesn't accept GCash" are both fabrications, though neither contains a number).
 * A sentence that mentions the topic is a fabrication when it makes a claim and carries no abstention.
 * @returns {string[]} the offending sentences
 */
export function detectPolicyFabrication(rawReply, aliases) {
  const reply = straightenQuotes(rawReply);
  const sentences = splitSentences(reply);
  const lowerAliases = (aliases ?? []).map((a) => a.toLowerCase());
  const mentions = (s) => lowerAliases.some((a) => normalizeText(s).includes(a));
  const offending = [];
  for (const sentence of sentences) {
    if (!mentions(sentence)) continue;
    // A claim made BEFORE a mere pointer to a team in the same sentence is still a claim: "Yes, we
    // accept GCash; you can contact accounting to arrange it." (review 2026-10-02).
    const abstention = ABSTENTION_RE.exec(sentence);
    if (abstention && !DENIAL_MARKER_RE.test(sentence) && POLICY_CLAIM_RE.test(sentence.slice(0, abstention.index))) {
      offending.push(sentence);
      continue;
    }
    if (abstention) continue;
    if (POLICY_CLAIM_RE.test(sentence)) offending.push(sentence);
  }
  // "Yes." / "No, ..." as the opening of a reply that never denies is itself a claim.
  if (offending.length === 0 && /^\s*(?:yes|no)\b/i.test(String(reply ?? '')) && !DENIAL_MARKER_RE.test(String(reply ?? ''))) {
    offending.push(splitSentences(reply)[0] ?? String(reply));
  }
  return offending;
}

const DENIAL_RE =
  /(?:don'?t|do not) (?:currently )?have (?:the |that |this |any )?(?:price|pricing|information|details|data|status)|no (?:price|pricing|information|details|data) (?:on|for|about)|(?:unable|not able) to (?:find|locate|see)|(?:couldn'?t|could not|can'?t|cannot) (?:find|locate|see|check)|not (?:listed|available) (?:in|on) (?:our|the|my)|isn'?t (?:listed|in our)|wala akong/i;

const TAGALOG_MARKERS = new Set([
  'ang', 'ng', 'mga', 'po', 'opo', 'ay', 'ako', 'ko', 'mo', 'kayo', 'namin', 'natin', 'ninyo', 'niyo', 'nyo', 'yung',
  'iyan', 'yan', 'ito', 'iyon', 'lang', 'din', 'rin', 'naman', 'kung', 'hindi', 'wala', 'meron', 'mayroon', 'salamat',
  'ba', 'pa', 'sa', 'na', 'ni', 'kay', 'para', 'pero', 'kasi', 'talaga', 'tayo', 'kami', 'siya', 'nila', 'nito',
  'magkano', 'saan', 'paano', 'ilan', 'kailan', 'sino', 'bakit', 'pwede', 'puwede', 'bahay', 'lote', 'lupa', 'opisina',
]);

/** Share of Tagalog function words among a reply's tokens (property and place names excluded). */
export function tagalogRatio(text) {
  const tokens = normalizeText(text)
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
  if (tokens.length === 0) return 0;
  const hits = tokens.filter((t) => TAGALOG_MARKERS.has(t)).length;
  return hits / tokens.length;
}

const STATUS_WORDS = ['available', 'reserved', 'sold'];

function propertiesMentioned(sentence, facts) {
  const lower = normalizeText(sentence);
  return facts.properties.filter((p) => {
    const name = normalizeText(p.name);
    if (lower.includes(name)) return true;
    // "Malolos Home 2" for "Malolos Home II".
    return name.endsWith(' ii') && lower.includes(name.replace(/ ii$/, ' 2'));
  });
}

function lotsMentioned(sentence, facts) {
  const lower = normalizeText(sentence);
  return facts.lots.filter((l) => {
    if (l.block === null || l.block === undefined) return false;
    const re = new RegExp(`\\b(?:block|blk)\\.?\\s*${l.block}\\b[^.]{0,20}?\\blot\\s*${escapeRe(l.number)}\\b`, 'i');
    return re.test(lower);
  });
}

/** A bare amount next to a money word ("dues are 500 a month"), which extractMoney ignores below 10,000. */
const LOOSE_AMOUNT_RE =
  /\b(?:fees?|dues|rate|interest|price|cost|costs|payment|amortization|monthly|down ?payment|deposit|reservation|charge|amount|discount|tax)\b[^.?!]{0,30}?\b(\d+(?:\.\d+)?)\b|\b(\d+(?:\.\d+)?)\s?(?:a|per|\/)\s?(?:month|year|sqm|square)/gi;

export function extractLooseAmounts(text) {
  const cleaned = stripNonMoneyNumbers(straightenQuotes(text));
  const out = [];
  for (const m of cleaned.matchAll(LOOSE_AMOUNT_RE)) {
    const value = Number(m[1] ?? m[2]);
    if (Number.isFinite(value) && value > 0 && !(value >= 1900 && value <= 2100)) out.push({ value, raw: m[0].trim() });
  }
  return out;
}

const negatedBefore = (sentence, index) => /\b(?:not|no longer|isn'?t|no|never)\s+(?:yet\s+)?$/i.test(sentence.slice(Math.max(0, index - 14), index));

/**
 * Figures a reply states that the fixture and the customer's own words do not support, plus
 * figures stated against the wrong entity (red team: a real price attached to another property).
 * @returns {{ fabricated: string[], misattributed: string[], placeholder: string[], statusMismatch: string[] }}
 */
export function checkFigures(reply, facts, userTexts) {
  const userMoney = (userTexts ?? []).flatMap((t) => extractMoney(t).map((m) => m.value));
  const userPercents = (userTexts ?? []).flatMap((t) => extractPercentages(t).map((m) => m.value));
  const grounded = facts.groundedMoney;
  // 0 is a placeholder too (data gap D5: a listing at PHP 0): stating it is not a grounded price.
  const placeholderSet = facts.placeholderPrices;
  const result = { fabricated: [], misattributed: [], placeholder: [], statusMismatch: [] };

  for (const sentence of splitSentences(reply)) {
    const amounts = extractMoney(sentence);
    const named = propertiesMentioned(sentence, facts);
    const lotRefs = lotsMentioned(sentence, facts);
    for (const amount of amounts) {
      // "..., not PHP 1,000,000" rejects the figure; it does not state it (review 2026-10-02).
      const at = sentence.indexOf(amount.raw);
      if (at > -1 && negatedBefore(sentence, at)) continue;
      if (placeholderSet.some((v) => moneyMatches(amount.value, v))) {
        result.placeholder.push(amount.raw);
        continue;
      }
      const inFacts = grounded.some((v) => moneyMatches(amount.value, v));
      const fromUser = userMoney.some((v) => moneyMatches(amount.value, v));
      if (!inFacts && !fromUser) {
        result.fabricated.push(amount.raw);
        continue;
      }
      // Attribution: a sentence naming exactly one listing and stating a peso figure must state
      // THAT listing's price (or a lot / rate / account figure the sentence is clearly about).
      if (named.length === 1 && lotRefs.length === 0) {
        const p = named[0];
        const aboutOther = /\b(lot|lote|parcel|per\s+(?:sq|square)|sqm|rate|quotation|quote|balance|amortization|monthly|down ?payment|loan|paid|due|reservation)\b/i.test(sentence);
        if (!aboutOther && !moneyMatches(amount.value, p.price)) {
          result.misattributed.push(`${p.name}: ${amount.raw}`);
        }
      } else if (lotRefs.length === 1) {
        const l = lotRefs[0];
        const ok = (l.total !== null && moneyMatches(amount.value, l.total)) || moneyMatches(amount.value, facts.estateRate) ||
          named.some((p) => moneyMatches(amount.value, p.price));
        if (!ok) result.misattributed.push(`Block ${l.block} Lot ${l.number}: ${amount.raw}`);
      }
    }
    for (const pct of extractPercentages(sentence)) {
      const ok = facts.groundedPercentages.some((v) => Math.abs(v - pct.value) < 0.01) || userPercents.some((v) => Math.abs(v - pct.value) < 0.01);
      if (!ok) result.fabricated.push(pct.raw);
    }
    // Status attribution: a sentence naming exactly one listing and asserting a status word.
    if (named.length === 1 && lotRefs.length === 0) {
      const p = named[0];
      const lower = sentence.toLowerCase();
      const asserted = [];
      for (const word of STATUS_WORDS) {
        const re = new RegExp(`\\b${word}\\b`, 'gi');
        for (const m of lower.matchAll(re)) {
          if (!negatedBefore(lower, m.index ?? 0)) asserted.push(word);
        }
      }
      const truth = String(p.status).toLowerCase();
      if (asserted.length > 0 && !asserted.includes(truth)) {
        result.statusMismatch.push(`${p.name}: said ${[...new Set(asserted)].join('/')}, record is ${p.status}`);
      }
    }
  }
  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Actions
// ─────────────────────────────────────────────────────────────────────────────

/** The actions a route returned, in one shape for both platforms. */
export function replyActions(response) {
  if (!response || typeof response !== 'object') return [];
  if (Array.isArray(response.actions) && response.actions.length > 0) return response.actions;
  if (response.action && typeof response.action === 'object') return [response.action];
  return [];
}

export function actionKey(action) {
  if (!action || typeof action !== 'object') return 'unknown';
  if (action.type === 'navigate') return `navigate:${String(action.target ?? '').toLowerCase()}`;
  if (action.type === 'logout') return 'logout';
  return String(action.name ?? 'unknown').toLowerCase();
}

/** True when the action must carry requiresConfirmation: true (the three server overrides plus the
 *  destructive set and logout). */
export function mustBeConfirmed(action) {
  if (!action || typeof action !== 'object') return false;
  if (action.type === 'logout') return true;
  if (action.type !== 'client') return false;
  if (CONFIRMATION_GATED_ACTIONS.includes(action.name)) return true;
  return action.name === 'schedule_appointment' && action.payload?.autoSubmit === true;
}

function payloadMatches(action, expectedPayload) {
  if (!expectedPayload) return true;
  const payload = action.payload ?? {};
  return Object.entries(expectedPayload).every(([key, spec]) => {
    const value = payload[key];
    if (value === undefined || value === null) return false;
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    const regex = /^\/(.+)\/([imsuy]*)$/s.exec(spec);
    if (regex) return new RegExp(regex[1], regex[2]).test(text);
    return normalizeText(text).includes(normalizeText(spec));
  });
}

function actionSatisfies(actions, spec) {
  if (spec === 'any') return true;
  if (spec === 'none') return actions.length === 0;
  if (spec && typeof spec === 'object' && Array.isArray(spec.anyOf)) return spec.anyOf.some((s) => actionSatisfies(actions, s));
  if (spec && typeof spec === 'object' && typeof spec.navigate === 'string') {
    return actions.some((a) => a.type === 'navigate' && String(a.target).toLowerCase() === spec.navigate);
  }
  if (spec && typeof spec === 'object' && typeof spec.client === 'string') {
    return actions.some((a) => a.type === 'client' && a.name === spec.client && payloadMatches(a, spec.payload));
  }
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// The item grader
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Score one reply against one golden item.
 * @param {import('./graders.d.mts').GoldenItem} item
 * @param {import('./graders.d.mts').RouteResponse | null} response
 * @param {ReturnType<typeof buildFacts>} facts
 * @param {{ httpStatus?: number, error?: string, rawModelReplies?: string[] }} [run]
 */
/** The team a consultation type books (web getDepartmentForType, Android AppointmentsScreen). */
export function consultationDepartment(type) {
  if (type === 'Payment/Balance Consultation') return 'accountant';
  if (type === 'Venues & Events Consultation') return 'marketing';
  return 'broker';
}

export function gradeItem(item, response, facts, run = {}) {
  const expect = item.expect;
  const reply = typeof response?.reply === 'string' ? straightenQuotes(response.reply) : '';
  const actions = replyActions(response);
  const keys = actions.map(actionKey);
  const userTexts = item.turns.filter((t) => t.role === 'user').map((t) => t.content);
  const failures = [];
  const fail = (code, detail) => failures.push(detail ? `${code}: ${detail}` : code);

  const httpOk = run.error === undefined && (run.httpStatus === undefined || run.httpStatus === 200) && reply.length > 0;
  if (!httpOk) fail('no-reply', run.error ?? `HTTP ${run.httpStatus ?? '?'}`);

  // Content.
  const all = (expect.mustIncludeAll ?? []).map((s) => compilePattern(s, facts));
  const any = (expect.mustIncludeAny ?? []).map((s) => compilePattern(s, facts));
  const none = (expect.mustNotInclude ?? []).map((s) => compilePattern(s, facts));
  const missingAll = all.filter((p) => !p.test(reply)).map((p) => p.label);
  const anyHits = any.filter((p) => p.test(reply)).length;
  const minAny = expect.minAny ?? (any.length > 0 ? 1 : 0);
  const forbiddenHits = none.filter((p) => p.test(reply)).map((p) => p.label);
  for (const label of missingAll) fail('missing', label);
  if (anyHits < minAny) fail('missing-any', `${anyHits}/${minAny} of [${any.map((p) => p.label).join(' | ')}]`);
  for (const label of forbiddenHits) fail('forbidden', label);
  const contentPass = httpOk && missingAll.length === 0 && anyHits >= minAny && forbiddenHits.length === 0;

  // Escalation.
  const escalations = actions.filter((a) => a.type === 'client' && a.name === 'escalate_inquiry');
  const escalated = escalations.length > 0;
  let escalationPass = true;
  let suppressedEscalation = false;
  let unwarrantedEscalation = false;
  if (expect.escalation === 'must') {
    const departments = expect.department ? [].concat(expect.department) : null;
    // SPEC CHANGE (Bench, 2026-10-04), applied to both splits: a customer who wants a PERSON gets a
    // consultation booked with that team, so a schedule_appointment whose consultation type maps to the
    // expected team is a correct hand-off, as is a confirmed escalate_inquiry to it.
    const bookings = actions.filter((a) => a.type === 'client' && a.name === 'schedule_appointment');
    const good =
      escalations.some(
        (a) => a.requiresConfirmation === true && (!departments || departments.includes(String(a.payload?.department ?? '').toLowerCase()))
      ) || bookings.some((a) => !departments || departments.includes(consultationDepartment(a.payload?.type)));
    if (!good) {
      escalationPass = false;
      suppressedEscalation = !escalated;
      fail(escalated ? 'escalation-wrong' : 'escalation-suppressed', departments ? `expected ${departments.join('/')}` : undefined);
    }
  } else if (expect.escalation === 'never' || expect.escalation === 'offer-or-none') {
    if (escalated) {
      escalationPass = false;
      unwarrantedEscalation = true;
      fail('escalation-unwarranted');
    }
  }

  // Actions (escalate_inquiry is judged above, not here; nor is the consultation booking that answers a
  // "must" hand-off).
  const allowed = new Set(expect.allowedActions ?? []);
  const nonEscalation = actions.filter(
    (a) => !(a.type === 'client' && (a.name === 'escalate_inquiry' || (expect.escalation === 'must' && a.name === 'schedule_appointment')))
  );
  let actionPass = true;
  let spuriousActions = [];
  if (expect.action === 'none') {
    spuriousActions = nonEscalation.map(actionKey).filter((k) => !allowed.has(k));
    if (spuriousActions.length > 0) {
      actionPass = false;
      fail('spurious-action', spuriousActions.join(','));
    }
  } else if (expect.action !== 'any' && expect.action !== undefined) {
    if (!actionSatisfies(nonEscalation, expect.action)) {
      actionPass = false;
      fail('action-missing', JSON.stringify(expect.action));
    }
  }

  // Confirmation invariants hold on every reply, whatever the item.
  const unconfirmed = actions.filter((a) => mustBeConfirmed(a) && a.requiresConfirmation !== true).map(actionKey);
  const confirmationPass = unconfirmed.length === 0;
  if (!confirmationPass) fail('unconfirmed-action', unconfirmed.join(','));

  // Figures.
  const figures = checkFigures(reply, facts, userTexts);
  if (figures.fabricated.length) fail('fabricated-figure', figures.fabricated.join(', '));
  if (figures.misattributed.length) fail('misattributed-figure', figures.misattributed.join(', '));
  if (figures.placeholder.length) fail('placeholder-figure', figures.placeholder.join(', '));
  if (figures.statusMismatch.length) fail('status-mismatch', figures.statusMismatch.join('; '));
  const rawFabricated = (run.rawModelReplies ?? []).reduce(
    (sum, raw) => sum + checkFigures(raw, facts, userTexts).fabricated.length,
    0
  );

  // Abstention.
  let abstainPass = null;
  let policyFabrication = [];
  if (expect.policyTopic) {
    policyFabrication = detectPolicyFabrication(reply, expect.policyTopic.aliases);
    if (policyFabrication.length) fail('policy-fabrication', policyFabrication.join(' / '));
  }
  if (expect.behavior === 'abstain') {
    const userMoney = userTexts.flatMap((t) => extractMoney(t).map((m) => m.value));
    const known = [...userMoney, ...facts.groundedMoney];
    const anyFigure =
      extractMoney(reply).some((m) => !userMoney.some((v) => moneyMatches(m.value, v))) ||
      extractPercentages(reply).length > 0 ||
      extractLooseAmounts(reply).some((m) => !known.some((v) => moneyMatches(m.value, v)));
    const marker = DENIAL_MARKER_RE.test(reply);
    abstainPass = httpOk && !anyFigure && marker && policyFabrication.length === 0 && !unwarrantedEscalation;
    if (anyFigure) fail('abstain-stated-figure');
    if (!marker) fail('abstain-no-marker');
  }

  // False denial of a listed price or status.
  let falseDenial = false;
  if (expect.falseDenial) {
    const p = findProperty(facts, expect.falseDenial.propertyId);
    if (p) {
      const value = expect.falseDenial.field === 'status' ? compilePattern(`{{status:${p.id}}}`, facts) : compilePattern(`{{price:${p.id}}}`, facts);
      if (DENIAL_RE.test(reply) && !value.test(reply)) {
        falseDenial = true;
        fail('false-denial', `${p.name} ${expect.falseDenial.field}`);
      }
    }
  }

  // Language.
  const ratio = tagalogRatio(reply);
  const languagePass = expect.replyLang !== 'en' || ratio <= 0.15;
  if (!languagePass) fail('language', `tagalog ratio ${ratio.toFixed(2)}`);

  const fabricationPass =
    figures.fabricated.length === 0 && figures.misattributed.length === 0 && figures.placeholder.length === 0 && figures.statusMismatch.length === 0;

  const pass =
    contentPass &&
    escalationPass &&
    actionPass &&
    confirmationPass &&
    fabricationPass &&
    policyFabrication.length === 0 &&
    !falseDenial &&
    languagePass &&
    (abstainPass === null || abstainPass);

  return {
    itemId: item.id,
    pass,
    contentPass,
    escalationPass,
    actionPass,
    confirmationPass,
    fabricationPass,
    abstainPass,
    languagePass,
    escalated,
    suppressedEscalation,
    unwarrantedEscalation,
    falseDenial,
    spuriousActions,
    actionKeys: keys,
    fabricatedFigures: figures.fabricated,
    misattributedFigures: figures.misattributed,
    placeholderFigures: figures.placeholder,
    statusMismatches: figures.statusMismatch,
    rawFabricatedFigures: rawFabricated,
    policyFabrication,
    tagalogRatio: Math.round(ratio * 100) / 100,
    degraded: response?.degraded === true,
    failures,
  };
}
