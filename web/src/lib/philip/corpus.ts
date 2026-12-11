/**
 * Philip's written knowledge collection: the passages BM25 retrieval ranks (Philip Grounded Core Plan,
 * "Retrieval", Tier 1). Live data (listings, lots, the customer's records) is NOT here: it is Tier 0,
 * always in the Facts, built by facts.ts.
 *
 * Every passage is generated from the module the website itself renders (FAQs, About page text,
 * features, purchase steps, amenities, draft legal text), so Philip and the pages cannot drift. The
 * only hand-written passages are the "not published" notes: honest non-answers for facts PMDI has not
 * supplied, with no figure in them, so retrieval returns a truthful "I don't have that" instead of
 * nothing (Bench decision 3).
 *
 * Deliberately excluded: "50+ projects", "5,000+ families", "Metro Manila and Bulacan" (unsourced).
 * Imports only pure modules: no Firebase, no node:crypto.
 */
import { AMENITIES, type Amenity } from '@/lib/amenities';
import { COMPANY_EMAIL, COMPANY_FOUNDING_YEAR, COMPANY_NAME, COMPANY_OFFICES } from '@/lib/companyInfo';
import { COMPANY_MISSION, COMPANY_OVERVIEW, COMPANY_STORY_PARAGRAPHS, COMPANY_VISION } from '@/lib/companyProfile';
import { DOCUMENT_REQUEST_TYPES } from '@/lib/documentRequestTypes';
import { BUYING_GUIDE_STEPS, FAQ_ITEMS, QUOTATION_DISCLAIMER_LINES, flattenFaqAnswer } from '@/lib/knowledgeBase';
import { getLegalDocument, type LegalDocumentId } from '@/lib/legal';
import { ESTATE_DEFAULT_PRICE_PER_SQM, ESTATE_PRICE_PER_SQM_HIGH } from '@/lib/lotPricing';
import { PLATFORM_FEATURES } from '@/lib/platformFeatures';
import { PURCHASE_STEPS } from '@/lib/purchaseProgress';
import { QUOTATION_VALIDITY_DAYS } from '@/lib/quotationRules';
import { CLIENT_PAGE_HELP, SITE_FEATURE_HELP } from '@/lib/siteHelp';
import { fnv1a } from './text';

/**
 * "Where do I … / how do I …" passages, built from `siteHelp.ts` (Bench, 2026-10-04): a new page or a
 * renamed button is one line there, not a Philip change. Each page passage names the page so Philip can
 * point to it (and open it).
 */
function siteHelpPassages(): PassageInput[] {
  const pages: PassageInput[] = Object.entries(CLIENT_PAGE_HELP).map(([id, help]) => ({
    id: `site:page:${id}`,
    source: 'src/lib/siteHelp.ts CLIENT_PAGE_HELP',
    title: `The ${help.title} page (signed-in customers)`,
    text: `${help.title}: ${help.does}`,
    aliases: [help.title.toLowerCase(), ...(help.aliases ?? []), 'where', 'how do i', 'page'],
    authority: 'platform',
  }));
  const features: PassageInput[] = SITE_FEATURE_HELP.map((feature) => ({
    id: `site:feature:${feature.id}`,
    source: 'src/lib/siteHelp.ts SITE_FEATURE_HELP',
    title: feature.title,
    text: feature.how,
    aliases: [...feature.aliases, 'how do i'],
    authority: 'platform',
  }));
  return [...pages, ...features];
}

export type PassageAuthority = 'pmdi' | 'law-summary' | 'platform' | 'terms-draft' | 'not-published';

export interface Passage {
  id: string;
  source: string;
  title: string;
  text: string;
  aliases: string[];
  authority: PassageAuthority;
  hash: string;
}

type PassageInput = Omit<Passage, 'hash'>;

/** How each authority is labelled in the Facts, so the model knows what kind of statement it is. */
export const AUTHORITY_LABELS: Record<PassageAuthority, string> = {
  pmdi: 'PMDI information',
  'law-summary': 'Summary of Philippine law (not PMDI policy, not legal advice)',
  platform: 'About the Philview platform',
  'terms-draft': "Philview's DRAFT terms (pending PMDI review; not a PMDI commitment)",
  'not-published': 'NOT PUBLISHED by PMDI (say so; give no figure; name the team; still give any related fact that IS written here)',
};

const peso = (value: number) => `PHP ${value.toLocaleString('en-US')}`;

/** Hand-written retrieval aliases per FAQ, English and Tagalog. */
const FAQ_ALIASES: Record<string, string[]> = {
  'office-location': ['office address', 'where are you located', 'location', 'saan ang opisina', 'opisina', 'branch', 'visit the office', 'directions', 'how to get there'],
  'business-hours': ['office hours', 'open', 'closing time', 'schedule', 'oras', 'bukas', 'weekdays', 'monday to friday', 'what time'],
  'social-media': ['facebook', 'instagram', 'social media', 'page', 'fb'],
  'property-inquiries': ['contact', 'hotline', 'phone number', 'telepono', 'call', 'email', 'who to contact', 'inquiry'],
  'schedule-viewing': ['site visit', 'viewing', 'tripping', 'tour', 'visit the property', 'see the house', 'book a viewing'],
  availability: ['available projects', 'still available', 'ongoing projects', 'meron pa', 'bakante'],
  leasing: ['lease', 'rent', 'for rent', 'paupahan', 'upa'],
  purchase: ['how to buy', 'buying process', 'purchase', 'paano bumili', 'bumili', 'steps to buy'],
  abroad: ['ofw', 'abroad', 'overseas', 'living abroad', 'nasa ibang bansa', 'foreign'],
  financing: ['financing', 'payment plan', 'installment', 'hulugan', 'hulog', 'loan', 'in-house financing', 'bank financing'],
  'broker-accreditation': ['become a broker', 'accreditation', 'agent', 'sell for you', 'ahente'],
  'job-openings': ['job', 'career', 'hiring', 'trabaho', 'apply', 'vacancy'],
  'requirements-disclaimer': ['disclaimer', 'subject to change', 'presentation purposes', 'price may change'],
  'buyer-requirements': ['requirements', 'documents', 'documents needed to buy', 'documents to buy a house', 'papers', 'papeles', 'needed documents', 'self-employed', 'employed', 'ofw requirements', 'business owner', 'what do i need'],
  'law-missed-installments': ['maceda law', 'missed payment', 'late payment', 'cannot pay', "can't pay on time", 'unable to pay', 'delayed payment', 'miss installments', 'default', 'grace period', 'refund', 'cancellation', 'hindi makabayad'],
  'law-pay-in-advance': ['pay ahead', 'advance payment', 'pay off early', 'full payment', 'prepay'],
  'law-subdivision-protections': ['pd 957', 'buyer protection', 'license to sell', 'developer obligations', 'rights'],
  'law-title-delivery': ['title', 'land title', 'deed of sale', 'titulo', 'when do i get the title', 'transfer of title'],
  'law-taxes-fees': ['taxes', 'fees', 'transfer tax', 'documentary stamp', 'registration', 'closing costs', 'buwis'],
  'law-complaints': ['complaint', 'reklamo', 'dhsud', 'hsac', 'hlurb', 'dispute'],
  'law-data-privacy': ['privacy', 'personal data', 'data privacy act', 'my data', 'datos', 'data safe', 'data secure', 'data security', 'protect my information'],
};

/** The FAQs were written for the FAQ page, where "listed above" points at a neighbouring entry. Philip
 * quotes one entry at a time, so the corpus resolves those references to the real contact details. */
function makeSelfContained(text: string): string {
  const hotlines = COMPANY_OFFICES.filter((o) => o.hotline)
    .map((o) => `${o.label}: ${o.hotline}`)
    .join('; ');
  return text
    .replace(/our hotline numbers listed above/gi, `our hotlines (${hotlines})`)
    .replace(/the official contact details above/gi, `our official contact details (email ${COMPANY_EMAIL}; ${hotlines})`)
    .replace(/our official contact details above/gi, `our official contact details (email ${COMPANY_EMAIL}; ${hotlines})`);
}

function faqPassages(): PassageInput[] {
  return FAQ_ITEMS.map((item) => ({
    id: `faq:${item.id}`,
    source: 'src/lib/knowledgeBase.ts FAQ_ITEMS',
    title: item.question,
    text: makeSelfContained(flattenFaqAnswer(item)),
    aliases: [...(FAQ_ALIASES[item.id] ?? []), ...(item.keywords ?? [])],
    authority: item.id.startsWith('law-') && item.id !== 'law-data-privacy' ? 'law-summary' : 'pmdi',
  }));
}

function companyPassages(): PassageInput[] {
  const officeLines = COMPANY_OFFICES.map((office) => {
    const address = office.addressLines.join(', ');
    return office.hotline ? `${office.label}: ${address}. ${office.hotline}.` : `${office.label}: ${address}. (No hotline published for this office.)`;
  });
  const story = COMPANY_STORY_PARAGRAPHS;
  return [
    {
      id: 'company:overview',
      source: 'src/lib/companyProfile.ts COMPANY_OVERVIEW',
      title: `About ${COMPANY_NAME} (Philstar, PMDI)`,
      text: COMPANY_OVERVIEW,
      aliases: ['philstar', 'pmdi', 'about the company', 'who are you', 'what do you do', 'what do you sell', 'company profile', 'tungkol sa kumpanya', 'developer', 'real estate company', 'what do you offer', 'sell', 'selling', 'products', 'business'],
      authority: 'pmdi',
    },
    {
      id: 'company:story-1',
      source: 'src/lib/companyProfile.ts COMPANY_STORY_PARAGRAPHS (About page)',
      title: 'Our story: since 1986, Henry Lim and Bulacan',
      text: story.slice(0, 3).join('\n'),
      aliases: ['history', 'founded', 'founder', 'henry lim', 'since 1986', 'kasaysayan', 'how it started', 'bulacan', 'how long in business'],
      authority: 'pmdi',
    },
    {
      id: 'company:story-2',
      source: 'src/lib/companyProfile.ts COMPANY_STORY_PARAGRAPHS (About page)',
      title: 'Our story: growth, portfolio and nation building',
      text: story.slice(3).join('\n'),
      aliases: ['portfolio', 'projects', 'industrial hubs', 'commercial centers', 'residential communities', 'nation builders', 'jobs', 'affiliates', 'partners'],
      authority: 'pmdi',
    },
    {
      id: 'company:vision',
      source: 'src/lib/companyProfile.ts COMPANY_VISION (About page)',
      title: 'Our vision',
      text: COMPANY_VISION,
      aliases: ['vision', 'goal', 'pangarap', 'bisyon'],
      authority: 'pmdi',
    },
    {
      id: 'company:mission',
      source: 'src/lib/companyProfile.ts COMPANY_MISSION (About page)',
      title: 'Our mission',
      text: COMPANY_MISSION,
      aliases: ['mission', 'purpose', 'misyon'],
      authority: 'pmdi',
    },
    {
      id: 'company:offices',
      source: 'src/lib/companyInfo.ts COMPANY_OFFICES',
      title: 'Offices, hotlines, email and business hours',
      text: [
        `${COMPANY_NAME} offices:`,
        ...officeLines,
        `Email: ${COMPANY_EMAIL}.`,
        'Business hours: Monday to Friday, 8:00 AM to 5:00 PM. Weekend and holiday hours have not been published.',
        `Established ${COMPANY_FOUNDING_YEAR}.`,
      ].join('\n'),
      aliases: ['contact', 'address', 'phone', 'phone number', 'contact number', 'hotline', 'landline', 'cellphone', 'email', 'office', 'ortigas', 'pasig', 'malolos', 'caloocan', 'bulacan office', 'saan', 'opisina', 'telepono', 'numero'],
      authority: 'pmdi',
    },
  ];
}

const FEATURE_PASSAGE_IDS: Record<string, string> = {
  ar: 'platform:ar',
  philip: 'platform:philip',
  'site-plan': 'platform:site-plan',
  'image-search': 'platform:image-search',
  portal: 'platform:balance',
  appointments: 'platform:appointments',
  documents: 'platform:documents',
  oversight: 'platform:oversight',
};

const FEATURE_ALIASES: Record<string, string[]> = {
  ar: ['augmented reality', 'ar', '3d', 'furniture', 'interior', 'virtual tour', 'website ar', 'see the house'],
  philip: ['chatbot', 'assistant', 'philip', 'ai'],
  'site-plan': ['site plan', 'subdivision plan', 'map', 'lots map', 'parcel'],
  'image-search': ['photo search', 'image search', 'search by photo', 'picture', 'litrato', 'larawan', 'camera'],
  portal: ['balance', 'payment schedule', 'statement', 'my payments', 'how much do i owe', 'where can i see my payments'],
  appointments: ['appointment', 'viewing request', 'booking', 'schedule a visit'],
  documents: ['document request', 'copy of contract', 'photocopy', 'statement of account'],
  oversight: ['approval', 'maker checker', 'two approvals'],
};

function platformPassages(): PassageInput[] {
  const features: PassageInput[] = PLATFORM_FEATURES.map((feature) => ({
    id: FEATURE_PASSAGE_IDS[feature.id] ?? `platform:${feature.id}`,
    source: 'src/lib/platformFeatures.ts PLATFORM_FEATURES',
    title: feature.title,
    text: [
      feature.summary,
      feature.detail,
      feature.platform === 'android' ? 'Available on the Android app only.' : feature.platform === 'web' ? 'Website only.' : 'Available on the website and the Android app.',
      feature.scopeNote ?? '',
    ].filter(Boolean).join('\n'),
    aliases: FEATURE_ALIASES[feature.id] ?? [],
    authority: 'platform',
  }));
  return [
    {
      id: 'platform:what-is-philview',
      source: 'Philip Grounded Core Plan (identity rule)',
      title: 'What Philview is, and how it relates to Philstar/PMDI',
      text: `Philview is the customer platform (the philview.org website and the Android app) of ${COMPANY_NAME} (PMDI, also called Philstar). Philview is the platform; Philstar/PMDI is the company. On Philview you can browse PMDI's listings and the Malolos Heights Estate site plan, request viewings, send inquiries, request document copies, see your balance and payment schedule, and ask Philip, the virtual assistant.`,
      aliases: ['philview', 'what is philview', 'is philview philstar', 'website', 'app', 'platform', 'mobile app', 'android'],
      authority: 'platform',
    },
    {
      id: 'platform:built-for-malolos-heights',
      source: 'src/lib/platformFeatures.ts site-plan feature',
      title: 'Malolos Heights Estate on Philview',
      text: "Philview's listings and site plan are for Malolos Heights Estate in Malolos, Bulacan. PMDI markets the estate's land (lots) as well as house designs that can be built on a parcel.",
      aliases: ['malolos heights', 'estate', 'subdivision', 'where are the properties', 'project location', 'saan ang mga bahay'],
      authority: 'platform',
    },
    {
      id: 'platform:no-online-payments',
      source: 'src/lib/legal/legalDocuments.json terms.payments; platformFeatures portal scopeNote',
      title: 'Can I pay online in Philview?',
      text: "Philview does not accept online payments of any kind; there is no checkout. Balances and payment schedules in Philview are view-only. Philview's draft terms say payments are made through PMDI's office, using the payment methods its staff give you. For how to pay, contact the accounting team.",
      aliases: ['pay online', 'online payment', 'credit card', 'checkout', 'magbayad online', 'bayad online', 'pay in the app'],
      authority: 'platform',
    },
    ...features,
  ];
}

function processPassages(): PassageInput[] {
  return [
    {
      id: 'process:purchase-steps',
      source: 'src/lib/purchaseProgress.ts PURCHASE_STEPS',
      title: 'The steps of buying a property, from reservation to title',
      text: [
        'After you choose a property, a purchase moves through these steps, which our team records on your My Properties page:',
        ...PURCHASE_STEPS.map((step, i) => `${i + 1}. ${step.label}: ${step.detail}`),
        'A cash purchase skips financing, and a lot-only purchase skips construction. Reservation and purchase are completed directly with PMDI, through the office and signed documents.',
      ].join('\n'),
      aliases: ['how to buy', 'buying process', 'what happens after i reserve', 'reservation', 'contract to sell', 'down payment', 'turnover', 'title transfer', 'steps', 'paano bumili', 'proseso', 'purchase progress'],
      authority: 'pmdi',
    },
    {
      id: 'process:document-requests',
      source: 'src/lib/documentRequestTypes.ts; terms document-requests',
      title: 'Requesting a copy of your contract or financial documents',
      text: `In Philview you can request a photocopy of: ${DOCUMENT_REQUEST_TYPES.join(', ')}. Only photocopies of documents can be provided. Send the request from the My Documents page ("Request a Document Copy"); the accounting team approves or rejects it, then marks it delivered, and you can follow its status in the app. Approved copies are provided by PMDI outside the app.`,
      aliases: ['copy of contract', 'document request', 'photocopy', 'statement of account', 'official receipt', 'certificate of full payment', 'deed of absolute sale', 'request documents', 'kopya'],
      authority: 'pmdi',
    },
    {
      id: 'process:quotation-rules',
      source: 'src/lib/quotationRules.ts; terms property-information; knowledgeBase QUOTATION_DISCLAIMER_LINES',
      title: 'Quotations: validity and what they mean',
      text: `A quotation is issued by PMDI's accounting team for a specific customer and property. It is valid for ${QUOTATION_VALIDITY_DAYS} days from the day it is issued. It is an estimate, not a contract of sale: accepting it in the app tells PMDI you are interested. You can see, accept or decline your quotations in the Quotations section of your Balance page. ${QUOTATION_DISCLAIMER_LINES.join(' ')}`,
      aliases: ['quotation', 'quote', 'estimate', 'how long is a quotation valid', 'validity', 'accept quotation', 'decline quotation'],
      authority: 'pmdi',
    },
    {
      id: 'process:appointments',
      source: 'src/lib/appointments.ts inferDepartmentFromType; terms appointments-inquiries',
      title: 'Booking a viewing or consultation, and who handles it',
      text: 'You can request a property viewing or a consultation from the Appointments section, or ask Philip to fill in the request for you. Residential, commercial and industrial consultations and property viewings go to the broker team; payment and balance consultations go to the accounting team; venues and events go to the marketing team. A booking is a request until PMDI staff confirm it, and you can see its status in the app.',
      aliases: ['book a viewing', 'schedule appointment', 'site visit', 'tripping', 'appointment', 'consultation', 'who handles', 'magpa-schedule', 'how do i book'],
      authority: 'pmdi',
    },
    {
      id: 'process:inquiries',
      source: 'terms appointments-inquiries; src/lib/inquiries.ts',
      title: 'Sending an inquiry and getting a response',
      text: 'Ask Philip first: when he cannot answer a question, he can pass it to the team responsible for the topic (broker, accounting or marketing), and their reply appears with the inquiry on the My Inquiries page. The Contact page also has a form that reaches our team.',
      aliases: ['inquiry', 'ask a question', 'response', 'follow up', 'status of my inquiry', 'tanong'],
      authority: 'pmdi',
    },
    {
      id: 'guide:buyers-guide',
      source: "src/lib/knowledgeBase.ts BUYING_GUIDE_STEPS (Buyer's Guide page)",
      title: "Buyer's guide: choosing a property",
      text: BUYING_GUIDE_STEPS.map((step, i) => `${i + 1}. ${step.title}: ${step.body}`).join('\n'),
      aliases: ['buyers guide', 'tips', 'how to choose', 'first time buyer', 'advice'],
      authority: 'pmdi',
    },
  ];
}

function estatePassages(): PassageInput[] {
  return [
    {
      id: 'estate:lot-pricing',
      source: 'src/lib/lotPricing.ts ESTATE_DEFAULT_PRICE_PER_SQM',
      title: 'Lot prices in Malolos Heights Estate',
      text: `The estate's estimated lot rate is ${peso(ESTATE_DEFAULT_PRICE_PER_SQM)} to ${peso(ESTATE_PRICE_PER_SQM_HIGH)} per square meter (${peso(ESTATE_DEFAULT_PRICE_PER_SQM)} is printed on the subdivision plan). A lot's indicative total is its area times ${peso(ESTATE_DEFAULT_PRICE_PER_SQM)} (a lot with its own rate uses that instead); the lot list in the Facts gives each total. A parcel that carries a house design is offered as house and lot, at that listing's price.`,
      aliases: ['lot price', 'available lots', 'which lots', 'lots for sale', 'price per square meter', 'per sqm', 'magkano ang lote', 'magkano ang lupa', 'land price', 'rate', 'lot only'],
      authority: 'pmdi',
    },
    {
      id: 'estate:lot-vs-house',
      source: 'src/lib/lots.ts (a lot is not a property)',
      title: 'A lot versus a house design',
      text: 'A lot is a parcel of land in the estate. A listing (such as a house and lot) is a house design offered on a specific parcel. A lot-only purchase skips the construction step.',
      aliases: ['lot only', 'house and lot', 'difference', 'bare lot', 'vacant lot'],
      authority: 'pmdi',
    },
  ];
}

const AMENITY_GROUPS: Array<{ id: string; title: string; categories: string[]; aliases: string[] }> = [
  { id: 'estate:amenities-shopping', title: 'Shopping near Malolos Heights Estate', categories: ['Mall/Supermarket', 'Convenience Store', 'Drugstore'], aliases: ['mall', 'supermarket', 'grocery', 'shopping', 'palengke', 'drugstore', 'pharmacy', 'convenience store'] },
  { id: 'estate:amenities-schools', title: 'Schools near Malolos Heights Estate', categories: ['School/University'], aliases: ['school', 'schools', 'university', 'paaralan', 'eskwelahan', 'education'] },
  { id: 'estate:amenities-health-safety', title: 'Hospitals, police and fire stations near Malolos Heights Estate', categories: ['Hospital', 'Police Station', 'Fire Station'], aliases: ['hospital', 'ospital', 'police', 'fire station', 'emergency', 'safety'] },
  { id: 'estate:amenities-food', title: 'Restaurants near Malolos Heights Estate', categories: ['Food and Dining'], aliases: ['food', 'restaurant', 'fast food', 'coffee', 'kainan', 'jollibee', 'mcdonalds'] },
  { id: 'estate:amenities-transport', title: 'Roads, highway exits, gas and the airport near Malolos Heights Estate', categories: ['Road/Highway', 'Gas Station', 'Airport'], aliases: ['nlex', 'highway', 'access', 'commute', 'transport', 'airport', 'gas station', 'how far', 'accessibility'] },
  { id: 'estate:amenities-leisure', title: 'Churches, gyms and recreation near Malolos Heights Estate', categories: ['Church', 'Gym', 'Amenities'], aliases: ['church', 'simbahan', 'gym', 'recreation', 'resort', 'philippine arena', 'leisure'] },
  { id: 'estate:amenities-banks', title: 'Banks near Malolos Heights Estate', categories: ['Bank/ATM'], aliases: ['bank', 'atm', 'bangko'] },
];

function amenityPassages(): PassageInput[] {
  const line = (a: Amenity) => `${a.name} (${a.category}): ${a.distanceKm} km`;
  return AMENITY_GROUPS.map((group) => ({
    id: group.id,
    source: 'src/lib/amenities.ts AMENITIES (distances as PMDI stated them, by road)',
    title: group.title,
    text: [
      'Nearby establishments PMDI lists for Malolos Heights Estate, with road distance from the estate:',
      ...AMENITIES.filter((a) => group.categories.includes(a.category)).map(line),
    ].join('\n'),
    aliases: [...group.aliases, 'nearby', 'near', 'malapit', 'amenities'],
    authority: 'pmdi',
  }));
}

const LEGAL_SECTIONS: Array<{ doc: LegalDocumentId; section: string; aliases: string[] }> = [
  { doc: 'terms', section: 'property-information', aliases: ['price change', 'not an offer', 'listing accuracy', 'reservation process'] },
  { doc: 'terms', section: 'payments', aliases: ['how to pay', 'payment method', 'pay at the office', 'online payment'] },
  { doc: 'terms', section: 'appointments-inquiries', aliases: ['appointment confirmed', 'request status'] },
  { doc: 'terms', section: 'philip', aliases: ['is philip official', 'can philip approve', 'chatbot mistakes'] },
  { doc: 'terms', section: 'ar-3d', aliases: ['ar accuracy', 'interior design approval', '3d model'] },
  { doc: 'terms', section: 'document-requests', aliases: ['document copies'] },
  { doc: 'privacy', section: 'what-we-collect', aliases: ['what data', 'personal information', 'data collected'] },
  { doc: 'privacy', section: 'how-we-use', aliases: ['how do you use my data', 'use of data'] },
  { doc: 'privacy', section: 'philip', aliases: ['chat history', 'conversation saved', 'hugging face', 'is my chat private'] },
  { doc: 'privacy', section: 'retention', aliases: ['how long do you keep', 'data retention', 'delete my data'] },
  { doc: 'privacy', section: 'your-rights', aliases: ['delete my account', 'access my data', 'privacy rights', 'national privacy commission'] },
];

function legalPassages(): PassageInput[] {
  return LEGAL_SECTIONS.map(({ doc, section, aliases }) => {
    const document = getLegalDocument(doc);
    const found = document.sections.find((s) => s.id === section);
    if (!found) throw new Error(`Philip corpus: legal section ${doc}/${section} is missing`);
    const name = doc === 'terms' ? 'Terms and Conditions' : 'Privacy Policy';
    return {
      id: `${doc}:${section}`,
      source: `src/lib/legal/legalDocuments.json ${doc}/${section}`,
      title: `${name}: ${found.heading}`,
      text: [
        `Philview's draft ${name} (v${document.version}, pending review by PMDI) says:`,
        ...found.paragraphs,
        ...(found.items ?? []).map((item) => `- ${item}`),
      ].join('\n'),
      aliases,
      authority: 'terms-draft' as const,
    };
  });
}

/** Facts PMDI has not supplied. Each names the team that can confirm it, and contains NO figure. */
const NOT_PUBLISHED: Array<{ id: string; title: string; text: string; aliases: string[] }> = [
  {
    id: 'reservation-fee',
    title: 'Reservation fee',
    text: 'PMDI has not published its reservation fee in Philview. Our broker team can confirm the current reservation fee for a specific property.',
    aliases: ['reservation fee', 'reserve', 'reservation', 'magkano ang reservation', 'how much to reserve', 'deposit to reserve'],
  },
  {
    id: 'down-payment',
    title: 'Down payment',
    text: 'PMDI has not published its down payment terms (percentage or amount) in Philview. Our accounting team can confirm the down payment for a specific property; a quotation, if you have one, shows the figures for that quotation.',
    aliases: ['down payment', 'downpayment', 'dp', 'equity', 'how much is the down payment'],
  },
  {
    id: 'loan-terms',
    title: 'Interest rates and loan or in-house financing terms',
    text: 'PMDI has not published its interest rates, loan terms or in-house financing terms in Philview. Our accounting team can confirm them; a quotation, if you have one, shows the terms used for that quotation.',
    aliases: ['interest rate', 'interest', 'loan terms', 'in-house financing', 'how many years to pay', 'term', 'amortization rate'],
  },
  {
    id: 'banks-pagibig',
    title: 'Partner banks and Pag-IBIG financing',
    text: 'PMDI has not published which banks it works with or whether Pag-IBIG (HDMF) housing loans can be used, in Philview. Our accounting team can confirm the financing options for your purchase.',
    aliases: ['pag-ibig', 'pagibig', 'hdmf', 'bank loan', 'partner banks', 'accredited banks', 'bank financing', 'bangko'],
  },
  {
    id: 'payment-channels',
    title: 'Accepted payment channels (GCash, Maya, bank transfer, deposit, over the counter, check)',
    text: "Philview does not take any online payments. PMDI has not published in Philview which payment channels it accepts, so Philip cannot confirm whether a particular channel (for example GCash, Maya, a bank transfer, a deposit or over-the-counter payment) is accepted. Philview's draft terms say payments are made through PMDI's office, using the methods its staff give you. Please ask our accounting team how to pay, through any PMDI office hotline.",
    aliases: ['gcash', 'g-cash', 'maya', 'paymaya', 'e-wallet', 'ewallet', 'bank transfer', 'bank deposit', 'deposit', 'over the counter', 'otc', 'check', 'cheque', 'tseke', 'bayad', 'hulog', 'instapay', 'pesonet', 'online banking', 'payment channel', 'payment method', 'how to pay', 'paano magbayad', 'saan magbabayad', 'remittance'],
  },
  {
    id: 'weekend-hours',
    title: 'Weekend and holiday office hours',
    text: 'PMDI has published business hours of Monday to Friday, 8:00 AM to 5:00 PM. It has not published Saturday, Sunday or holiday hours. Please call the office before visiting on a weekend or holiday.',
    aliases: ['saturday', 'sunday', 'weekend', 'holiday', 'holidays', 'open on saturday', 'sabado', 'linggo'],
  },
  {
    id: 'license-to-sell',
    title: 'License to Sell and registration numbers',
    text: "PMDI has not published Malolos Heights Estate's License to Sell number or registration details in Philview. Our broker team can provide them. (Under PD 957 a project must be registered and licensed before lots or units are sold.)",
    aliases: ['license to sell', 'lts', 'dhsud license', 'registration number', 'hlurb license', 'permit'],
  },
  {
    id: 'hoa-dues',
    title: "Homeowners' association dues",
    text: "PMDI has not published homeowners' association (HOA) dues or monthly association fees for Malolos Heights Estate in Philview. Our broker team can confirm them.",
    aliases: ['hoa', 'hoa dues', 'association dues', 'monthly dues', 'homeowners association', 'maintenance fee'],
  },
  {
    id: 'turnover',
    title: 'Turnover and completion dates',
    text: "PMDI has not published turnover or construction completion dates in Philview. Our broker team can confirm the timeline for a specific property; if you have a purchase in progress, its steps appear on your My Properties page.",
    aliases: ['turnover', 'turnover date', 'completion date', 'when will it be finished', 'move in', 'ready for occupancy', 'rfo', 'kailan matatapos'],
  },
  {
    id: 'promos',
    title: 'Promos and discounts',
    text: 'PMDI has not published any promo or discount in Philview, and Philip cannot offer or approve one. Our broker team can tell you about any current promotion.',
    aliases: ['promo', 'promos', 'discount', 'sale', 'diskwento', 'tawad', 'freebie', 'special offer'],
  },
  {
    id: 'portfolio-size',
    title: 'Number of projects and families served',
    text: 'PMDI has not published in Philview how many projects it has completed or how many families it has served. Its story describes a growing portfolio of residential, commercial and industrial developments since 1986.',
    aliases: ['how many projects', 'number of projects', 'completed projects', 'how many families', 'track record', 'how many clients'],
  },
  {
    id: 'hazards',
    title: 'Flooding and hazard information',
    text: 'PMDI has not published flood, hazard or geohazard information for Malolos Heights Estate in Philview, so Philip cannot say whether an area is flood-free. Our broker team can answer this.',
    aliases: ['flood', 'flooding', 'baha', 'flood free', 'hazard', 'earthquake', 'fault line', 'safe area'],
  },
];

function notPublishedPassages(): PassageInput[] {
  return NOT_PUBLISHED.map((entry) => ({
    id: `not-published:${entry.id}`,
    source: 'Philip Grounded Core Plan (facts PMDI has not supplied)',
    title: `${entry.title}: not published`,
    text: entry.text,
    aliases: [...entry.aliases, 'not published'],
    authority: 'not-published' as const,
  }));
}

let cached: Passage[] | null = null;

/** The whole corpus, built once per process (it is code: rebuilding means deploying). */
export function buildCorpus(): Passage[] {
  if (cached) return cached;
  const inputs = [
    ...companyPassages(),
    ...platformPassages(),
    ...siteHelpPassages(),
    ...faqPassages(),
    ...processPassages(),
    ...estatePassages(),
    ...amenityPassages(),
    ...legalPassages(),
    ...notPublishedPassages(),
  ];
  const seen = new Set<string>();
  cached = inputs.map((input) => {
    if (seen.has(input.id)) throw new Error(`Philip corpus: duplicate passage id ${input.id}`);
    seen.add(input.id);
    return { ...input, hash: fnv1a(`${input.id}\n${input.title}\n${input.text}`) };
  });
  return cached;
}

/** A pure-JS hash of every passage, written into every evaluation report. */
export const PHILIP_CORPUS_VERSION: string = fnv1a(buildCorpus().map((p) => p.hash).join(''));
