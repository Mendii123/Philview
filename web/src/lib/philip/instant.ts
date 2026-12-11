/**
 * Turns Philip answers in code, before any model call (Bench, 2026-10-31: 8-22 s for "open my
 * appointments"). Each one is a shape the code can read for certain, and every sentence and figure comes
 * from the same composers as basic mode, so nothing here can say more than the records do. Anything
 * else returns null and goes to the model as before: this layer only shortens what it recognises.
 *
 * The model's prompt is deliberately untouched, so the new abilities below are code-only: it never sees
 * INSTANT_ACTION_NAMES, and its measured accuracy still stands.
 *
 * An instant turn never counts against `philip-site-daily`: the routes spend that pool only once this
 * returns null (2026-11-09). It still counts against the caller's own burst limit and daily cap.
 */
import { DOCUMENT_REQUEST_TYPES, type DocumentRequestType } from '@/lib/documentRequestTypes';
import { canonicalCustomerPage, CUSTOMER_FEATURE_GUIDES, customerPageHelp, featureForHelp, findCustomerFeature, isCustomerHelpQuestion, type GuideHistoryTurn } from '@/lib/customerGuide';
import type { InstantActionName } from '@/types/actions';
import { COMPANY_OFFICES } from '@/lib/companyInfo';
import { composeCompanySummary, composePriceLine } from './compose';
import type { PhilipContext } from './context';
import type { CatalogueProperty } from './dataSource';
import { answerFromRecords } from './degraded';
import { asksOwnRecord, composeBudgetAnswer, wantsUnreadRecords } from './degradedFacts';
import { findPropertiesInText, publishedPrice } from './facts';
import { asksAvailability, asksOtherAmount, asksPrice, explicitHumanRequest, isQuestion, mentionsLotTerms } from './intents';
import { getDefaultIndex } from './retrieve';
import { normalizeText } from './text';

export type InstantAction =
  | { type: 'navigate'; target: string; payload?: Record<string, unknown>; description: string; requiresConfirmation: false }
  | { type: 'logout'; description: string; requiresConfirmation: true }
  | {
      type: 'client';
      name: 'show_balance' | 'set_view_mode' | 'filter_properties' | 'show_property' | InstantActionName;
      payload: Record<string, unknown>;
      description: string;
      requiresConfirmation: boolean;
    };

export type InstantAnswer = { reply: string; actions: InstantAction[]; source: string };

export interface InstantInput {
  ctx: PhilipContext;
  message: string;
  platform: 'web' | 'android';
  /** What this client can open; on Android its declared capabilities. */
  navTargets: readonly string[];
  /** The existing action names it runs. */
  actions: readonly string[];
  /** Which of INSTANT_ACTION_NAMES it runs. An APK that declares none is never sent one. */
  instantActions: readonly string[];
  currentPage?: string;
  currentPropertyId?: string;
  history?: readonly GuideHistoryTurn[];
  /** Older Android builds advertised filter_properties but only opened the list. */
  propertyFilters?: boolean;
}

// ── Reading a command ────────────────────────────────────────────────────────────────────────────

const clean = (message: string) =>
  normalizeText(message)
    .replace(/[?!.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const POLITE_LEAD = /^(?:(?:hi|hello|hey|ok|okay|philip|please|pls|kindly|paki|po)\s+)*(?:(?:can|could|would|will) you\s+(?:please\s+)?)?/;
const OPEN_VERB =
  /^(?:open(?: up)?|go(?: back)? to|take me(?: back)? to|bring me to|navigate to|head to|switch to|show(?: me)?|view|see|display|pull up|buksan(?: mo)?|pakibuksan|ipakita(?: mo)?(?: sa akin)?|pakita(?: mo)?|punta(?: tayo| ka)?(?: sa)?|pumunta(?: sa)?)\s+/;
const DETERMINER = /^(?:(?:the|my|our|your|all|ang|yung|aking|sa)\s+)+/;
const TRAILING = /\s+(?:page|tab|section|screen|please|pls|po|now|for me|naman)$/;

/** What the customer asked to open, when the whole message is one such command; else null. */
function requestedPlace(message: string): string | null {
  const lead = clean(message).replace(POLITE_LEAD, '');
  if (!OPEN_VERB.test(lead)) return null;
  let place = lead.replace(OPEN_VERB, '');
  while (TRAILING.test(place)) place = place.replace(TRAILING, '');
  return place;
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────────

type Place = {
  aliases: string[];
  label: string;
  /** Navigation target per platform. Omitted: that platform has no such place. */
  web?: string;
  android?: string;
  /** Only exists behind a sign-in on web. */
  signedIn?: boolean;
  /** The page is reached by an existing action rather than a navigation. */
  action?: 'show_balance';
};

const PLACES: readonly Place[] = [
  { aliases: ['dashboard', 'overview'], label: 'your Dashboard', web: 'dashboard', android: 'dashboard', signedIn: true },
  { aliases: ['properties', 'property list', 'listings', 'houses', 'house list', 'browse properties', 'bahay'], label: 'Browse Properties', web: 'properties', android: 'properties' },
  { aliases: ['my properties', 'properties i bought', 'purchase progress', 'purchase', 'purchases'], label: 'My Properties', web: 'myProperties', android: 'myProperties', signedIn: true },
  { aliases: ['wishlist', 'saved properties', 'saved houses', 'saved', 'favorites', 'favourites'], label: 'Saved Properties', web: 'wishlist', android: 'wishlist', signedIn: true },
  { aliases: ['balance', 'payments', 'finances', 'transactions', 'quotations', 'statement', 'statement of account'], label: 'Balance', web: 'balance', android: 'balance', signedIn: true, action: 'show_balance' },
  { aliases: ['appointments', 'appointment', 'bookings', 'schedule'], label: 'My Appointments', web: 'appointments', android: 'appointments', signedIn: true },
  { aliases: ['inquiries', 'inquiry', 'questions', 'replies'], label: 'My Inquiries', web: 'inquiries', android: 'inquiries', signedIn: true },
  { aliases: ['documents', 'document requests', 'document request'], label: 'My Documents', web: 'documents', android: 'documents', signedIn: true },
  { aliases: ['interiors', 'interior requests', 'interior request', 'designs', 'interior designs'], label: 'My Interior Requests', web: 'interiors', android: 'interiors', signedIn: true },
  { aliases: ['company', 'company info', 'company information', 'company details'], label: 'Company Information', web: 'company', android: 'company', signedIn: true },
  { aliases: ['profile', 'account', 'settings', 'account settings'], label: 'your Profile', web: 'profile', android: 'menu', signedIn: true },
  { aliases: ['activity'], label: 'Activity', android: 'activity' },
  { aliases: ['notifications', 'notification', 'alerts'], label: 'Notifications', web: 'notifications', android: 'notifications', signedIn: true },
  { aliases: ['image search', 'photo search', 'search by photo'], label: 'Image Search', web: 'image_search', android: 'image_search' },
  { aliases: ['past conversations', 'chat history', 'old conversations'], label: 'Past conversations', web: 'chat_history', android: 'chat_history', signedIn: true },
  { aliases: ['ar', 'ar view', 'ar viewer'], label: 'the AR viewer', android: 'ar_viewer' },
  { aliases: ['faq', 'faqs', 'frequently asked questions'], label: 'Frequently Asked Questions', web: 'faqs', android: 'company' },
  { aliases: ['home', 'home page', 'homepage', 'landing page'], label: 'Home', web: 'home', android: 'dashboard' },
  { aliases: ['sign in', 'login', 'log in'], label: 'Sign in', web: 'login' },
  { aliases: ['reset password', 'forgot password'], label: 'Reset password', web: 'reset-password' },
  { aliases: ['email verification', 'verify email', 'verification page'], label: 'Email verification', web: 'verify-email' },
  { aliases: ['about', 'about us', 'about philstar', 'our story', 'story'], label: 'Our Story', web: 'our-story', android: 'company' },
  { aliases: ['featured projects', 'projects'], label: 'Featured Projects', web: 'featured-projects' },
  { aliases: ['buyers guide', "buyer's guide", 'guide'], label: "the Buyer's Guide", web: 'buyers-guide' },
  { aliases: ['features', 'philview features'], label: 'Features', web: 'features' },
  { aliases: ['contact', 'contact us', 'contact page', 'contact form'], label: 'Contact', web: 'contact', android: 'company' },
  { aliases: ['terms', 'terms and conditions', 'terms of service'], label: 'Terms and Conditions', web: 'terms', android: 'terms' },
  { aliases: ['privacy', 'privacy policy'], label: 'the Privacy Policy', web: 'privacy', android: 'privacy' },
  { aliases: ['cookies', 'cookie policy'], label: 'the Cookie Policy', web: 'cookies' },
];

const MAP_PLACES = new Set(['map', 'map view', 'site plan', 'lot map', 'subdivision plan', 'estate map', 'properties on the map', 'lots on the map']);
const AVAILABLE_PLACES = new Set(['available properties', 'available houses', 'available listings', 'available homes', 'properties for sale', 'houses for sale']);

const navigate = (target: string, label: string): Extract<InstantAction, { type: 'navigate' }> => ({ type: 'navigate', target, description: `open ${label}`, requiresConfirmation: false });

function answerOpenCommand(input: InstantInput): InstantAnswer | null {
  if (isCustomerHelpQuestion(input.message)) return null;
  const requested = requestedPlace(input.message);
  if (!requested) return null;
  // "My Properties" is a real page, not a possessive to strip off "Properties".
  const withoutArticles = requested.replace(/^(?:(?:all(?: of)?|the|ang|yung|sa)\s+)+/, '');
  const place = [requested, withoutArticles].find(candidate => PLACES.some(p => p.aliases.includes(candidate))) ?? requested.replace(DETERMINER, '');
  const canRun = (name: string) => input.actions.includes(name);
  const canOpen = (target: string) => input.navTargets.includes(target);
  // An installed APK opens the list for both of these, so only an app with this layer gets them.
  const opensViews = input.platform === 'web' || input.instantActions.length > 0;
  if (MAP_PLACES.has(place) && canRun('set_view_mode') && opensViews) {
    return {
      reply: 'Opening Map View, the estate site plan.',
      actions: [{ type: 'client', name: 'set_view_mode', payload: { mode: 'map' }, description: 'switch to map view', requiresConfirmation: false }],
      source: 'open-map',
    };
  }
  if (AVAILABLE_PLACES.has(place) && canRun('filter_properties') && (input.platform === 'web' || input.propertyFilters)) {
    return {
      reply: 'Opening the available properties.',
      actions: [{ type: 'client', name: 'filter_properties', payload: { status: 'Available' }, description: 'show the available properties', requiresConfirmation: false }],
      source: 'open-available',
    };
  }
  const match = PLACES.find((p) => p.aliases.includes(place));
  if (!match) return answerFeatureGuide(input, place) ?? answerOpenProperty(input, place);
  const signedIn = input.ctx.account.access === 'verified';
  // The company page sits behind a sign-in on web, and Our Story is its public twin.
  if (input.platform === 'web' && !signedIn && match.web === 'company') {
    return { reply: 'Opening Our Story.', actions: [navigate('our-story', 'Our Story')], source: 'open-page' };
  }
  if (input.platform === 'web' && match.signedIn && !signedIn) {
    return { reply: `${match.label} is behind your account. Taking you to sign in.`, actions: [navigate('login', 'the sign-in page')], source: 'open-sign-in' };
  }
  const target = input.platform === 'web' ? match.web : match.android;
  if (!target) {
    if (input.platform === 'android' && match.web === 'reset-password') return answerFeatureGuide(input, place);
    if (input.platform === 'android' && match.web === 'login') {
      return { reply: 'You are already in the signed-in app. Open Profile & Settings and use Logout to return to sign-in; review the confirmation before signing out.', actions: [], source: 'open-hint' };
    }
    if (input.platform === 'android' && match.web === 'verify-email') {
      return { reply: 'Follow the verification link in your email, then return to the app. Profile & Settings shows your email verification status.', actions: [], source: 'open-hint' };
    }
    if (input.platform === 'web' && match.aliases[0] === 'notifications') {
      return { reply: 'Your notifications are under the bell at the top of the page.', actions: [], source: 'open-hint' };
    }
    if (input.platform === 'web' && match.aliases[0] === 'image search') {
      return { reply: 'Use the photo button beside this message box, or paste a picture here, and I will look for a similar property.', actions: [], source: 'open-hint' };
    }
    if (input.platform === 'web' && match.android === 'activity') {
      return { reply: 'On the website, use My Inquiries, My Documents and My Interior Requests in the customer navigation. Activity is the Android app screen that gathers those three.', actions: [], source: 'open-hint' };
    }
    if (input.platform === 'web' && match.android === 'ar_viewer') {
      return { reply: 'AR viewing is in the Android app. The website has a 3D preview on a property detail page. On Android, open a supported property and tap View in AR.', actions: [], source: 'open-hint' };
    }
    if (input.platform === 'android' && match.web) {
      return { reply: `${match.label} is a website page. Open philview.org to use it. In the app, FAQ is under your Home profile avatar.`, actions: [], source: 'open-hint' };
    }
    return null;
  }
  const label = input.platform === 'android' ? customerPageHelp(target, 'android')?.title ?? match.label : match.label;
  if (match.action && canRun(match.action)) {
    return {
      reply: `Opening ${label}.`,
      actions: [{ type: 'client', name: match.action, payload: {}, description: `open ${label}`, requiresConfirmation: false }],
      source: 'open-page',
    };
  }
  if (!canOpen(target)) return null;
  return { reply: `Opening ${label}.`, actions: [navigate(target, label)], source: 'open-page' };
}

function answerOpenProperty(input: InstantInput, place: string): InstantAnswer | null {
  if (!input.actions.includes('show_property') || input.ctx.publicFacts.catalogue.state !== 'loaded') return null;
  const catalogue = input.ctx.publicFacts.catalogue.data;
  const named = findPropertiesInText(place, catalogue);
  if (named.length !== 1) return null;
  const property = named[0];
  const remainder = clean(place).replace(clean(property.name), '').replace(/\b(?:property|listing|house|details|for|of|the)\b/g, '').trim();
  if (remainder) return null;
  if (input.platform === 'web' && input.ctx.account.access !== 'verified') {
    return input.navTargets.includes('login')
      ? { reply: `Sign in to open ${property.name}'s details.`, actions: [navigate('login', 'Sign in')], source: 'open-sign-in' }
      : null;
  }
  return { reply: `Opening ${property.name}.`, actions: [{ type: 'client', name: 'show_property', payload: { propertyId: property.id }, description: `open ${property.name}`, requiresConfirmation: false }], source: 'open-property' };
}

type Feature = (typeof CUSTOMER_FEATURE_GUIDES)[number];

/** A feature's steps on this platform, offering to open its page; answerGuideFollowup reads the offer. */
function guideAnswer(input: InstantInput, feature: Feature, lead = '', source = 'feature-guide'): InstantAnswer {
  const destination = feature[input.platform];
  const offer = input.navTargets.includes(destination.target) && (!feature.signedIn || input.ctx.account.access === 'verified')
    ? ` Would you like me to open ${destination.where}?` : '';
  return { reply: `${lead}${feature.title}: ${destination.how}${offer}`, actions: [], source };
}

/**
 * "Can I book a viewing for it on Friday?" and "Can I speak to an accountant about my payment?" are
 * requests, not how-tos: a day or time, or a request for a person, sends the turn to the model.
 */
const MENTIONS_WHEN = /\b(?:today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next (?:week|month)|\d{1,2}(?::\d{2})? ?(?:am|pm))\b/;
const isRequestNotHowTo = (message: string) => explicitHumanRequest(message) || MENTIONS_WHEN.test(clean(message));

function answerFeatureGuide(input: InstantInput, opening?: string): InstantAnswer | null {
  if (!opening && (!isCustomerHelpQuestion(input.message) || isRequestNotHowTo(input.message))) return null;
  const feature = opening ? findCustomerFeature(opening) : featureForHelp(input.message, input.history);
  if (!feature) return null;
  if (!opening) return guideAnswer(input, feature);
  const destination = feature[input.platform];
  const signedIn = input.ctx.account.access === 'verified';
  const how = `${feature.title}: ${destination.how}`;
  if ((feature.signedIn || feature.propertyRelated) && !signedIn) {
    return input.platform === 'web' && input.navTargets.includes('login')
      ? { reply: `Sign in to use ${destination.where}. ${how}`, actions: [navigate('login', 'Sign in')], source: 'open-sign-in' }
      : { reply: `Sign in to use ${destination.where}. ${how}`, actions: [], source: 'feature-guide' };
  }
  if (input.platform === 'web' && !signedIn && destination.target === 'profile') return { reply: how, actions: [], source: 'feature-guide' };
  if (!input.navTargets.includes(destination.target)) return null;
  const named = input.ctx.publicFacts.catalogue.state === 'loaded'
    ? findPropertiesInText(input.message, input.ctx.publicFacts.catalogue.data) : [];
  const onScreen = input.ctx.publicFacts.catalogue.state === 'loaded'
    ? input.ctx.publicFacts.catalogue.data.find(p => p.id === input.currentPropertyId) : undefined;
  const property = named.length === 1 ? named[0] : onScreen ?? (input.ctx.focus.length === 1 ? input.ctx.focus[0] : undefined);
  if (feature.propertyRelated && property && destination.target === 'properties' && input.actions.includes('show_property')) {
    return { reply: `Opening ${property.name}. ${how}`, actions: [{ type: 'client', name: 'show_property', payload: { propertyId: property.id }, description: `open ${property.name}`, requiresConfirmation: false }], source: 'open-feature' };
  }
  const action = navigate(destination.target, destination.where);
  if (feature.propertyRelated && property && destination.target === 'ar_viewer') action.payload = { propertyId: property.id };
  return { reply: `Opening ${destination.where}. ${how}`, actions: [action], source: 'open-feature' };
}

const PAGE_WORDS = /\b(?:page|screen|tab|button|section|open|find|access|use)\b/;
const WHERE_IS_PAGE = /^(?:(?:hi|hello|please|philip)\s+)*(?:where|saan)(?:\s+(?:is|are|do i see|can i see|makikita))?(?:\s+(?:my|the|ang|yung|aking|ko))*\s+/;

function answerPageHelp(input: InstantInput): InstantAnswer | null {
  if (/^(?:where am i|what (?:page|screen) am i (?:on|in)|nasaan ako)[?!.\s]*$/i.test(input.message.trim()) && input.currentPage) {
    const route = input.currentPage.split(/[/?]/)[0];
    const target = canonicalCustomerPage(input.currentPage);
    const label = route === 'property-detail' ? 'a property detail page' : route === 'legal' ? 'a legal document' : customerPageHelp(target, input.platform)?.title;
    if (label) return { reply: `You are on ${label}.`, actions: [], source: 'current-page' };
  }
  if (!isCustomerHelpQuestion(input.message) || isRequestNotHowTo(input.message)) return null;
  const text = clean(input.message);
  // "About" is Our Story's alias and also a preposition ("a question about my payment").
  const match = PLACES.find(p => p.aliases.some(alias => alias !== 'about' && ` ${text} `.includes(` ${alias} `)));
  if (!match) return null;
  const target = input.platform === 'web' ? match.web : match.android;
  const help = customerPageHelp(target ?? '', input.platform);
  // Only a question about the page itself: "where are my appointments", "which tab has my balance".
  // "Can I pay off my balance early?" and "How can I contact you?" ask something else (2026-11-09).
  const subject = text.replace(WHERE_IS_PAGE, '');
  if (!help || !(PAGE_WORDS.test(text) || match.aliases.includes(subject))) return null;
  return { reply: `${help.where} ${help.does}`.trim(), actions: [], source: 'page-guide' };
}

function answerGuideFollowup(input: InstantInput): InstantAnswer | null {
  if (!/^(?:yes(?: please)?|yes open it|open it|take me there|go there|please do|oo|sige)[.?!\s]*$/i.test(input.message.trim())) return null;
  const last = input.history?.at(-1);
  if (last?.role !== 'assistant') return null;
  const guide = CUSTOMER_FEATURE_GUIDES.find(feature => {
    const place = feature[input.platform];
    return last.content.includes(`${feature.title}: ${place.how}`) && last.content.endsWith(`Would you like me to open ${place.where}?`);
  });
  return guide ? answerFeatureGuide(input, guide.aliases[0]) : null;
}

function answerGuideOverview(input: InstantInput): InstantAnswer | null {
  if (!/^(?:help|(?:what|which) (?:app |philview )?features(?: (?:are there|do you have))?|what can (?:you|i) do(?: (?:here|in (?:the )?app|on philview))?|how can you help(?: me)?)[?!.\s]*$/i.test(input.message.trim())) return null;
  const pages = [...new Set(PLACES.filter(place => {
    const target = place[input.platform];
    return target && input.navTargets.includes(target);
  }).map(place => customerPageHelp(place[input.platform]!, input.platform)?.title ?? place.label))];
  return { reply: `I can help you open ${pages.join(', ')}. I can explain the buttons and steps for ${CUSTOMER_FEATURE_GUIDES.map(guide => guide.title.toLowerCase()).join(', ')}. Try "Go to balance" or "Where is the loan calculator?".`, actions: [], source: 'guide-overview' };
}

// ── Pleasantries ─────────────────────────────────────────────────────────────────────────────────

const NAME_TAIL = '(?: philip| po| there)*$';
const GREETING = new RegExp(`^(?:hi|hello|hey|good (?:morning|afternoon|evening)|kumusta|kamusta|musta|magandang (?:umaga|hapon|gabi))${NAME_TAIL}`);
const THANKS = new RegExp(`^(?:thanks|thank you(?: so much| very much)?|thx|ty|salamat|maraming salamat)${NAME_TAIL}`);

function answerPleasantry(message: string): InstantAnswer | null {
  const text = clean(message);
  if (GREETING.test(text)) return { reply: 'Hi! How can I help today with properties, appointments, or your account?', actions: [], source: 'greeting' };
  if (THANKS.test(text)) return { reply: "You're welcome! Is there anything else I can help with?", actions: [], source: 'thanks' };
  return null;
}

// ── New abilities (always confirmed first) ───────────────────────────────────────────────────────

/** "Can you save…" is a request; "can I save…" and "how do I save…" ask how, and are not. */
const ASKS_HOW = /^(?:how|what|why|where|when|which|who|is|are|does|do|did|can i|could i|may i|paano|ano|bakit|saan)\b/;
const SAVE_VERB = /\b(?:save|bookmark|i-?save)\b|\badd\b.*\b(?:wishlist|saved|favou?rites?)\b|\bput\b.*\b(?:wishlist|saved|favou?rites?)\b/;
const UNSAVE_VERB = /\b(?:unsave|un-?bookmark)\b|\b(?:remove|delete|take|alisin|tanggalin)\b.*\b(?:wishlist|saved|favou?rites?)\b/;
const THIS_ONE = /\b(?:this|it|that|ito|iyan)\b/;

function propertyMeant(input: InstantInput, text: string): CatalogueProperty | null {
  const { ctx, message } = input;
  const catalogue = ctx.publicFacts.catalogue.state === 'loaded' ? ctx.publicFacts.catalogue.data : [];
  const named = findPropertiesInText(message, catalogue);
  if (named.length === 1) return named[0];
  return named.length === 0 && THIS_ONE.test(text) && ctx.focus.length === 1 ? ctx.focus[0] : null;
}

function answerSaved(input: InstantInput): InstantAnswer | null {
  const text = clean(input.message);
  if (ASKS_HOW.test(text)) return null;
  const unsave = UNSAVE_VERB.test(text);
  if (!unsave && !SAVE_VERB.test(text)) return null;
  const name = unsave ? 'unsave_property' : 'save_property';
  if (!input.instantActions.includes(name)) return null;
  const property = propertyMeant(input, text);
  if (!property) return null;
  if (input.ctx.account.access !== 'verified') {
    return { reply: 'Please sign in first, and I can save properties for you.', actions: [navigate('login', 'the sign-in page')], source: 'save-sign-in' };
  }
  const description = unsave ? `remove ${property.name} from your Saved Properties` : `save ${property.name} to your Saved Properties`;
  return {
    reply: `I can ${description}.`,
    actions: [{ type: 'client', name, payload: { propertyId: property.id, propertyName: property.name }, description, requiresConfirmation: true }],
    source: 'saved',
  };
}

const DOCUMENT_ALIASES: ReadonlyArray<[RegExp, DocumentRequestType]> = [
  [/\b(?:contract to sell|cts|contract)\b/, 'Contract to Sell'],
  [/\bdeed\b/, 'Deed of Absolute Sale'],
  [/\b(?:statement of account|soa|statement)\b/, 'Statement of Account'],
  [/\b(?:official receipt|receipt|proof of payment)\b/, 'Official Receipt / Proof of Payment'],
  [/\b(?:certificate of full payment|full payment certificate)\b/, 'Certificate of Full Payment'],
];
const REQUEST_VERB = /\b(?:request|need|want|get|order|send me|give me|kailangan|gusto|humihingi|hingi)\b/;
const COPY_WORD = /\b(?:copy|copies|photocopy|kopya)\b/;

function answerDocumentRequest(input: InstantInput): InstantAnswer | null {
  if (!input.instantActions.includes('request_document')) return null;
  const text = clean(input.message);
  if (ASKS_HOW.test(text) || !REQUEST_VERB.test(text) || !COPY_WORD.test(text)) return null;
  const documentType = DOCUMENT_ALIASES.find(([re]) => re.test(text))?.[1];
  if (!documentType || !DOCUMENT_REQUEST_TYPES.includes(documentType)) return null;
  if (input.ctx.account.access !== 'verified') {
    return { reply: 'Please sign in first, and I can request that document for you.', actions: [navigate('login', 'the sign-in page')], source: 'document-sign-in' };
  }
  const description = `send our accounting team a request for a copy of your ${documentType}`;
  return {
    reply: `I can ${description}.`,
    actions: [{ type: 'client', name: 'request_document', payload: { documentType }, description, requiresConfirmation: true }],
    source: 'document-request',
  };
}

const MARK_READ = /^(?:please |pls |can you |could you )?(?:mark|set) (?:all )?(?:of )?(?:my |the )?(?:notifications?|alerts?)(?: all)? (?:as )?(?:read|seen)$|^(?:please |pls |can you |could you )?mark all (?:as )?read$/;

function answerMarkRead(input: InstantInput): InstantAnswer | null {
  if (!input.instantActions.includes('mark_notifications_read') || input.ctx.account.access !== 'verified') return null;
  if (!MARK_READ.test(clean(input.message))) return null;
  const description = 'mark all your notifications as read';
  return {
    reply: `I can ${description}.`,
    actions: [{ type: 'client', name: 'mark_notifications_read', payload: {}, description, requiresConfirmation: true }],
    source: 'mark-read',
  };
}

// ── Plain questions the records answer ───────────────────────────────────────────────────────────

const SIMPLE_QUESTION_MAX = 70;
/** Reasoning, conditions, comparisons, or two questions in one: the model's job, not a record lookup. */
const NOT_A_LOOKUP =
  /\b(?:why|if|after|before|until|when i|compare|versus|vs|recommend|suggest|should|better|worth it|can i|could i|may i|how do|how can|how should|kung|bakit|paano|pwede|puwede|and|tsaka|saka|pati)\b/;

function isPlainLookup(message: string): boolean {
  const text = clean(message);
  return message.length <= SIMPLE_QUESTION_MAX && isQuestion(message) && !explicitHumanRequest(message) && !NOT_A_LOOKUP.test(text);
}

function answerLookup(input: InstantInput): InstantAnswer | null {
  const { ctx, message } = input;
  if (!isPlainLookup(message)) return null;
  const catalogue = ctx.publicFacts.catalogue.state === 'loaded' ? ctx.publicFacts.catalogue.data : [];
  const named = findPropertiesInText(message, catalogue);
  if (named.length === 1) {
    const [property] = named;
    // A taken house is not priced in the Facts (one buyer per house): G11 words those on the model path.
    const open = property.status?.toLowerCase() === 'available' && publishedPrice(property) !== null;
    const asksListing = (asksPrice(message) || asksAvailability(message)) && !asksOtherAmount(message) && !mentionsLotTerms(message);
    return open && asksListing ? { reply: composePriceLine(property, ctx.staleStamp), actions: [], source: 'listing' } : null;
  }
  if (named.length > 1) return null;
  // Questions about the customer's own record need a verified uid, which the composers check themselves.
  const ownRecord = asksOwnRecord(message);
  if (ownRecord && ctx.account.access === 'not-signed-in') {
    const signIn = input.platform === 'web' && input.navTargets.includes('login') ? [navigate('login', 'the sign-in page')] : [];
    return { reply: 'Please sign in to see your own records, such as your balance and appointments.', actions: signIn, source: 'account-sign-in' };
  }
  const answer = answerFromRecords(ctx, message, [], null, false);
  if (!answer || (answer.source === 'account') !== ownRecord) return null;
  return { reply: answer.reply, actions: [], source: answer.source };
}

// ── Common questions, answered from the company card and the corpus (exhibit, 2026-11-09) ───────
// Each is matched as the WHOLE message, so anything with more in it still goes to the model.

const bare = (message: string) => clean(message).replace(POLITE_LEAD, '').replace(/\s+(?:po|please|pls|naman)$/, '');
/** "This", "there" and "ito" point at something; only a fresh chat with nothing on screen reads them as Philview. */
const freshContext = (input: InstantInput) => !input.currentPropertyId && input.ctx.focus.length === 0 && (input.history?.length ?? 0) === 0;
const passageText = (id: string) => getDefaultIndex().passages.find((p) => p.id === id)?.text ?? '';
const guide = (id: string) => CUSTOMER_FEATURE_GUIDES.find((g) => g.id === id)!;

const ABOUT_DEICTIC = /^(?:what(?:'s| is|s) (?:this|this app|this website|this site)|ano (?:ito|ba ito))$/;
const ABOUT = new RegExp(`^(?:${[
  "what(?:'s| is|s) (?:philview|phil view|philstar|pmdi)(?: all about| about)?",
  'who are (?:you|you guys|u)',
  "who(?:'s| is) philip",
  'what are you',
  'what do you (?:sell|offer)',
  'what does (?:philstar|pmdi|philview) (?:sell|offer|do)',
  'tell me about (?:philstar|pmdi|philview|your company|yourselves|yourself)',
  '(?:tungkol saan|ano) ang (?:philstar|philview|pmdi)',
  'sino (?:kayo|ka)',
].join('|')})$`);
const ABOUT_PHILIP = /\b(?:who are|what are you|philip|sino)\b/;

function answerAbout(input: InstantInput): InstantAnswer | null {
  const text = bare(input.message);
  if (!ABOUT.test(text) && !(ABOUT_DEICTIC.test(text) && freshContext(input))) return null;
  const me = ABOUT_PHILIP.test(text) ? "I'm Philip, Philview's virtual assistant. " : '';
  return { reply: `${me}${composeCompanySummary()} I can help you browse the listings and lots, book a viewing, or check your account.`, actions: [], source: 'about' };
}

const OFFICE = /^(?:where(?:'s| is| are) (?:your|the|ur) (?:(?:main |ortigas |bulacan |caloocan )?office|offices|address)|where are you(?: guys)? (?:located|based)|(?:what(?:'s| is) )?(?:your |the )?(?:office )?address(?:es)?|(?:your |the )?office (?:address|location)s?|where can i find (?:you|your office)|saan (?:ang|po ang) (?:opisina|office)(?: (?:nyo|ninyo|niyo))?|saan kayo(?: matatagpuan)?)$/;
const DIRECTIONS = /^(?:how (?:do|can) i get (?:there|to your office|to the office)|directions(?: to (?:your|the) office)?|paano pumunta (?:dyan|diyan|doon|sa (?:opisina|office)(?: (?:nyo|ninyo|niyo))?))$/;

function answerOffice(input: InstantInput): InstantAnswer | null {
  const text = bare(input.message);
  const directions = DIRECTIONS.test(text);
  // "How do I get there" after talking about a house or the estate means that place, not the office.
  if (!OFFICE.test(text) && !(directions && (freshContext(input) || /\b(?:office|opisina)\b/.test(text)))) return null;
  const named = COMPANY_OFFICES.filter((o) => text.includes(o.label.toLowerCase().replace(/ office$/, '')));
  const offices = named.length ? named : COMPANY_OFFICES;
  const line = (o: (typeof COMPANY_OFFICES)[number]) => `${o.label}: ${o.addressLines.join(', ')}.${o.hotline ? ` ${o.hotline}.` : ''}`;
  const hours = passageText('company:offices').split('\n').find((l) => l.startsWith('Business hours')) ?? '';
  const body = offices.length === 1 ? line(offices[0]) : ['Our offices:', ...offices.map((o) => `- ${line(o)}`)].join('\n');
  const note = directions ? '\nDirections are not published in Philview, so please call the office before you visit.' : '';
  return { reply: `${body}${hours ? `\n${hours}` : ''}${note}`, actions: [], source: 'offices' };
}

const APP = /^(?:do you have (?:an?|your own) (?:mobile |android |phone |iphone |ios )?app|do you have (?:a )?(?:mobile|android) (?:app|version)|(?:is there|meron ba(?:ng)?|may) (?:an? )?(?:mobile |android |iphone |ios )?app(?: ba)?(?: kayo)?|is philview (?:an app|on (?:android|iphone|ios|google play|play store))|(?:where|how) (?:can|do) i (?:download|get|install) (?:the|your) (?:mobile |android )?app|download (?:the )?app)$/;

function answerApp(input: InstantInput): InstantAnswer | null {
  if (!APP.test(bare(input.message))) return null;
  const feature = guide('app-download');
  // In the app the answer is "you are using it": no offer to open Home.
  if (input.platform === 'android') return { reply: `${feature.title}: ${feature.android.how}`, actions: [], source: 'app' };
  return guideAnswer(input, feature, 'Philview has an Android app. ', 'app');
}

const OBJECT = '(?: (?:a|an|the|one of your|your))?(?: (?:property|properties|house|home|lot|unit|house and lot))?';
const HOW_TO_BUY = new RegExp(`^(?:${[
  `how (?:do|can|could|would) (?:i|we) (?:buy|purchase|avail|acquire)${OBJECT}(?: (?:from you|from philstar|from pmdi|here|on philview|with you))?`,
  `how to (?:buy|purchase)${OBJECT}`,
  `what (?:are|is) the (?:steps|process|buying process|purchase process)(?: (?:to|for) (?:buy|buying|purchase|purchasing)${OBJECT})?`,
  '(?:the )?(?:buying|purchase|purchasing) process',
  `steps to (?:buy|purchase)${OBJECT}`,
  'paano (?:bumili|mag-?avail|makabili)(?: ng (?:bahay|lote|property|house and lot))?',
].join('|')})$`);

function answerHowToBuy(input: InstantInput): InstantAnswer | null {
  if (!HOW_TO_BUY.test(bare(input.message))) return null;
  const steps = passageText('process:purchase-steps');
  return steps ? { reply: `${steps}\nI can help you choose a property or book a viewing first.`, actions: [], source: 'purchase-steps' } : null;
}

const BUDGET = /^(?:(?:show me|list|give me|find me|do you have|are there|what are|which are|what|which|meron ba(?:ng)?|may)\s+)*(?:(?:the|any|some|your|available|mga|ng)\s+)*(?:houses?|homes?|properties|property|listings?|units?|house and lots?|bahay)(?:\s+(?:available|for sale|you have|that cost|costing|priced))?\s+(?:under|below|less than|cheaper than|not more than|no more than|up to|within|at most|for under|for less than|mababa sa)\s+(?:php|p|₱)?\s*(\d+(?:\.\d+)?)\s*(m|mil|million|milyon|k|thousand)?(?:\s+(?:pesos?|php|budget|only|lang))*$/;

/** The budget the customer named, in pesos; null when it is not a plain amount. */
function budgetOf(message: string): number | null {
  const text = normalizeText(message).replace(/(\d),(?=\d)/g, '$1').replace(/[?!]+/g, ' ').replace(/[.,]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim().replace(POLITE_LEAD, '');
  const match = BUDGET.exec(text);
  if (!match) return null;
  const unit = match[2] ?? '';
  const amount = Number(match[1]) * (/^(?:k|thousand)$/.test(unit) ? 1_000 : unit ? 1_000_000 : 1);
  // "Under 12" with no unit is not a price anyone can read for certain.
  return Number.isFinite(amount) && amount >= 100_000 ? amount : null;
}

function answerBudget(input: InstantInput): InstantAnswer | null {
  const budget = budgetOf(input.message);
  if (budget === null || input.ctx.publicFacts.catalogue.state !== 'loaded') return null;
  return { reply: composeBudgetAnswer(budget, input.ctx.publicFacts.catalogue.data, input.ctx.staleStamp), actions: [], source: 'budget' };
}

const SITE_VISIT = /^(?:i(?:'d| would) like to |i want to |i wanna |let me |can i |could i |may i |gusto ko(?:ng)? (?:mag-?)?)?(?:book|schedule|set up|arrange|request)(?: (?:me|us))?(?: (?:a|an))? (?:site visit|site viewing|property viewing|house viewing|house tour|property tour|site tour|tripping|viewing|visit|tour)(?: (?:now|today))?$|^magpa-?(?:schedule|book) (?:ng )?(?:site visit|viewing|tripping)$/;

/** "Book a site visit" with no house or time: the steps and an offer. The booking itself stays confirmed. */
function answerSiteVisit(input: InstantInput): InstantAnswer | null {
  const text = bare(input.message);
  if (!SITE_VISIT.test(text)) return null;
  const visit = /\b(?:site|tripping)\b/.test(text) ? 'a site visit' : 'a viewing';
  const feature = guide('appointment-booking');
  if (input.ctx.account.access !== 'verified') {
    const signIn = input.platform === 'web' && input.navTargets.includes('login') ? [navigate('login', 'the sign-in page')] : [];
    return { reply: `Please sign in to book ${visit}. ${feature.title}: ${feature[input.platform].how}`, actions: signIn, source: 'site-visit-sign-in' };
  }
  const lead = `I can help you book ${visit}. Tell me which property and the weekday and time you prefer (office hours are Monday to Friday, 8:00 AM to 5:00 PM), and I will fill in the request for you to review and confirm. `;
  return guideAnswer(input, feature, lead, 'site-visit');
}

const AR_CHIP = /^(?:view|see|try|open|show me)(?: (?:a|the|my))? (?:property|house|home|unit) in (?:ar|augmented reality)$/;

function answerArChip(input: InstantInput): InstantAnswer | null {
  return AR_CHIP.test(bare(input.message)) ? guideAnswer(input, guide('ar-viewing')) : null;
}

// ── The turn ─────────────────────────────────────────────────────────────────────────────────────

/** Sign-out reads the same on both platforms and always asks first. */
const SIGN_OUT = /^(?:please |pls |can you )?(?:log ?out|logout|sign ?out|sign me out|log me out)(?: please| pls| po)?$/;

function answerSignOut(message: string): InstantAnswer | null {
  if (!SIGN_OUT.test(clean(message))) return null;
  return { reply: 'I can sign you out.', actions: [{ type: 'logout', description: 'sign you out', requiresConfirmation: true }], source: 'sign-out' };
}

/** The turn's answer when code can give it for certain; null sends it to the model. */
export async function answerInstantly(input: InstantInput, loadAllAccount: () => Promise<PhilipContext>): Promise<InstantAnswer | null> {
  const direct =
    answerPleasantry(input.message) ??
    answerSignOut(input.message) ??
    answerGuideOverview(input) ??
    answerGuideFollowup(input) ??
    answerOpenCommand(input) ??
    answerFeatureGuide(input) ??
    answerPageHelp(input) ??
    answerSaved(input) ??
    answerDocumentRequest(input) ??
    answerMarkRead(input) ??
    answerAbout(input) ??
    answerOffice(input) ??
    answerApp(input) ??
    answerHowToBuy(input) ??
    answerBudget(input) ??
    answerSiteVisit(input) ??
    answerArChip(input);
  if (direct) return direct;
  if (!isPlainLookup(input.message)) return null;
  // A record the keyword check skipped is read first; a failed read keeps the Facts it had.
  const ctx = wantsUnreadRecords(input.ctx, input.message) ? await loadAllAccount().catch(() => input.ctx) : input.ctx;
  return answerLookup({ ...input, ctx });
}
