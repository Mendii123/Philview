import { describe, expect, it, vi } from 'vitest';
import { composeDegradedAnswer } from '@/lib/philip/degraded';
import { answerInstantly, type InstantInput } from '@/lib/philip/instant';
import type { PhilipContext } from '@/lib/philip/context';
import type { CatalogueProperty } from '@/lib/philip/dataSource';
import { CLIENT_ACTION_NAMES, INSTANT_ACTION_NAMES } from '@/types/actions';
import { CUSTOMER_FEATURE_GUIDES, customerPageHelp } from '@/lib/customerGuide';
import { getRolePageIds } from '@/lib/appRoutes';
import { COMPANY_OFFICES } from '@/lib/companyInfo';
import { PURCHASE_STEPS } from '@/lib/purchaseProgress';
import { fixtureContext } from './helpers/fakePhilipData';

const listing = (id: string, name: string, status: string, price: number) =>
  ({ id, name, status, price, type: 'House and Lot', features: [], nearbyPlaces: [] }) as unknown as CatalogueProperty;
const tierra = listing('p1', 'Tierra Vista', 'Available', 12_520_000);
const villa = listing('p2', 'Villa Hasen', 'Sold', 0);

const context = (access: 'verified' | 'none', focus: CatalogueProperty[] = []) =>
  ({
    publicFacts: { catalogue: { state: 'loaded', data: [tierra, villa] }, lots: { state: 'loaded', data: [] } },
    account: {
      access,
      sections: Object.fromEntries(['balance', 'schedule', 'appointments', 'requests', 'quotations', 'progress'].map((n) => [n, { state: 'not-loaded' }])),
    },
    focus,
    staleStamp: '',
    retrieval: { confident: false, top: null, passageIds: [] },
  }) as unknown as PhilipContext;

const WEB_TARGETS = ['dashboard', 'properties', 'myProperties', 'wishlist', 'balance', 'appointments', 'inquiries', 'documents', 'interiors', 'company', 'profile', 'faqs', 'our-story', 'buyers-guide', 'terms', 'login'];
const OLD_APK_TARGETS = ['dashboard', 'properties', 'appointments', 'balance', 'company', 'menu', 'notifications', 'image_search', 'ar_viewer'];

const web = (message: string, ctx = context('verified')): InstantInput => ({
  ctx, message, platform: 'web', navTargets: WEB_TARGETS, actions: CLIENT_ACTION_NAMES, instantActions: INSTANT_ACTION_NAMES,
});
const oldApk = (message: string): InstantInput => ({
  ctx: context('verified'), message, platform: 'android', navTargets: OLD_APK_TARGETS, actions: CLIENT_ACTION_NAMES, instantActions: [],
});
const ask = (input: InstantInput) => answerInstantly(input, async () => input.ctx);
const target = (a: Awaited<ReturnType<typeof ask>>) => (a?.actions[0]?.type === 'navigate' ? a.actions[0].target : undefined);
const actionName = (a: Awaited<ReturnType<typeof ask>>) => (a?.actions[0]?.type === 'client' ? a.actions[0].name : undefined);

describe('Philip answers in code before the model', () => {
  const customerPages = [
    ['dashboard', 'dashboard'], ['properties', 'properties'], ['my properties', 'myProperties'],
    ['saved properties', 'wishlist'], ['balance', 'balance'], ['appointments', 'appointments'],
    ['inquiries', 'inquiries'], ['documents', 'documents'], ['interiors', 'interiors'],
    ['company', 'company'], ['profile', 'profile'],
  ] as const;

  it('covers every customer web route, with the route map as the independent inventory', async () => {
    expect(customerPages.map(([, page]) => page).sort()).toEqual(getRolePageIds('client').sort());
    for (const [words, expected] of customerPages) {
      const result = await ask(web(`please open ${words}`));
      expect(target(result) ?? (actionName(result) === 'show_balance' ? 'balance' : undefined), words).toBe(expected);
    }
  });

  it('opens every supported Android destination, including its extra customer screens', async () => {
    const phone = { ...oldApk(''), navTargets: [...OLD_APK_TARGETS, 'inquiries', 'documents', 'interiors', 'myProperties', 'wishlist', 'activity', 'terms', 'privacy', 'chat_history'], instantActions: INSTANT_ACTION_NAMES };
    const places = [...customerPages.filter(([, page]) => page !== 'profile'), ['profile', 'menu'], ['home', 'dashboard'], ['activity', 'activity'], ['notifications', 'notifications'], ['image search', 'image_search'], ['AR viewer', 'ar_viewer'], ['FAQ', 'company'], ['terms', 'terms'], ['privacy', 'privacy'], ['past conversations', 'chat_history']];
    for (const [words, expected] of places) {
      const result = await ask({ ...phone, message: `open ${words}` });
      expect(target(result) ?? (actionName(result) === 'show_balance' ? 'balance' : undefined), words).toBe(expected);
      expect(customerPageHelp(expected, 'android'), words).toBeTruthy();
    }
  });

  it('answers feature how-tos on each platform without executing the underlying operation', async () => {
    for (const guide of CUSTOMER_FEATURE_GUIDES) {
      for (const platform of ['web', 'android'] as const) {
        const input = platform === 'web' ? web(`How do I use ${guide.aliases[0]}?`) : oldApk(`How do I use ${guide.aliases[0]}?`);
        const result = await ask(input);
        expect(result?.reply, `${platform}/${guide.id}`).toContain(guide[platform].how);
        expect(result?.actions, `${platform}/${guide.id}`).toEqual([]);
      }
    }
  });

  it('uses the current screen and gates the Android filter fix on a capability', async () => {
    expect((await ask({ ...oldApk('Where am I?'), currentPage: 'dashboard' }))?.reply).toContain('Home');
    expect((await ask({ ...web('Where am I?'), currentPage: 'profile' }))?.reply).toContain('Profile');
    const old = await ask(oldApk('show me available properties'));
    expect(actionName(old)).not.toBe('filter_properties');
    expect(old?.reply).not.toBe('Opening the available properties.');
    const newer = await ask({ ...oldApk('show me available properties'), propertyFilters: true });
    expect(newer?.actions[0]).toMatchObject({ name: 'filter_properties', payload: { status: 'Available' } });
  });

  it('keeps My Properties distinct from Browse Properties', async () => {
    expect(target(await ask(web('open my properties')))).toBe('myProperties');
    expect(target(await ask(web('open all of my properties')))).toBe('myProperties');
    expect(target(await ask(web('open the properties')))).toBe('properties');
  });

  it('opens Home on Android and a known listing on either platform', async () => {
    expect(target(await ask(oldApk('go to home')))).toBe('dashboard');
    for (const input of [web('open Tierra Vista'), oldApk('open Tierra Vista')]) {
      const result = await ask(input);
      expect(actionName(result)).toBe('show_property');
      expect(result?.actions[0]).toMatchObject({ payload: { propertyId: 'p1' } });
    }
  });

  it('opens the website bell and chat history through declared local destinations', async () => {
    const input = web('open my notifications');
    input.navTargets = [...input.navTargets, 'notifications', 'chat_history'];
    expect(target(await ask(input))).toBe('notifications');
    expect(target(await ask({ ...input, message: 'open past conversations' }))).toBe('chat_history');
  });

  it('keeps guest listing details behind the same sign-in gate as a property-card tap', async () => {
    expect(target(await ask(web('open Tierra Vista', context('none'))))).toBe('login');
    expect(target(await ask(web('take me to the loan calculator for Tierra Vista', context('none'))))).toBe('login');
    expect(await ask(web('open the owner approvals'))).toBeNull();
  });

  it('opens the on-screen listing for its tools, while an explicit property name still wins', async () => {
    const base = { ...web('open the loan calculator'), ctx: context('verified', [villa]), currentPropertyId: 'p1' };
    expect((await ask(base))?.actions[0]).toMatchObject({ name: 'show_property', payload: { propertyId: 'p1' } });
    expect((await ask({ ...base, message: 'open the loan calculator for Villa Hasen' }))?.actions[0]).toMatchObject({ payload: { propertyId: 'p2' } });
    expect((await ask(web('what can you do?')))?.reply).toContain('loan calculator');
  });

  it('answers button-location questions with platform-specific steps without taking an action', async () => {
    const phone = await ask(oldApk('Where can I change my password?'));
    expect(phone?.reply).toMatch(/Profile|profile/);
    expect(phone?.reply).toContain('Change Password');
    expect(phone?.reply).not.toContain('account menu beside');
    expect(phone?.actions).toEqual([]);
    const browser = await ask(web('Where is the loan calculator?'));
    expect(browser?.reply).toMatch(/property|listing/i);
    expect(browser?.reply).toMatch(/loan calculator/i);
    expect(browser?.actions).toEqual([]);
  });

  it('takes the customer to the feature page and names the remaining button', async () => {
    const result = await ask(oldApk('take me to change my password'));
    expect(target(result)).toBe('menu');
    expect(result?.reply).toContain('Change Password');
    const map = await ask(web('where is the property map?'));
    expect(map?.reply).toMatch(/Map View/);
    expect(map?.actions).toEqual([]);
  });

  it('does not turn an app-help question into a save, booking, or other write', async () => {
    for (const message of ['How do I request a document?', 'Where is Cancel request?', 'How do I accept a quotation?']) {
      const result = await ask(web(message));
      expect(result?.reply, message).toBeTruthy();
      expect(result?.actions, message).toEqual([]);
    }
  });

  it('opens the offered feature on a follow-up, without consuming an unrelated yes', async () => {
    const question = await ask(oldApk('Where can I change my password?'));
    const followup = await ask({ ...oldApk('yes please'), history: [{ role: 'assistant', content: question!.reply }] });
    expect(target(followup)).toBe('menu');
    expect(await ask({ ...oldApk('yes please'), history: [{ role: 'assistant', content: 'Please confirm the appointment request.' }] })).toBeNull();
    expect((await ask(web('show me how to request a document')))?.actions).toEqual([]);
  });

  it('opens a page when the whole message is that command', async () => {
    for (const [message, page] of [
      ['open my appointments', 'appointments'],
      ['Take me to my documents', 'documents'],
      ['can you please open the wishlist page?', 'wishlist'],
      ['show me my profile', 'profile'],
      ['buksan ang FAQ', 'faqs'],
      ["go to the buyer's guide", 'buyers-guide'],
    ] as const) {
      expect(target(await ask(web(message))), message).toBe(page);
    }
  });

  it('leaves anything more than the command to the model', async () => {
    for (const message of [
      'show me houses under 12 million with a pool',
      'open the house with the biggest lot',
      'what can you show me',
    ]) {
      expect(await ask(web(message)), message).toBeNull();
    }
  });

  it('uses the balance and map actions the clients already run', async () => {
    expect(actionName(await ask(web('open my balance')))).toBe('show_balance');
    expect(actionName(await ask(web('show me the site plan')))).toBe('set_view_mode');
    expect(actionName(await ask(web('show me the available properties')))).toBe('filter_properties');
  });

  it('sends a signed-out visitor to sign in for a page behind an account, not for a public one', async () => {
    const guest = context('none');
    expect(target(await ask(web('open my balance', guest)))).toBe('login');
    expect(target(await ask(web('open the buyers guide', guest)))).toBe('buyers-guide');
    expect(target(await ask(web('open the company page', guest)))).toBe('our-story');
  });

  it('on Android opens only what that app declared', async () => {
    expect(target(await ask(oldApk('open my settings')))).toBe('menu');
    expect(target(await ask(oldApk('open the faqs')))).toBe('company');
    // v1.11.0 and older declare no My Documents: the model explains where it is.
    expect(await ask(oldApk('open my documents'))).toBeNull();
    expect(await ask(oldApk('open the terms'))).toBeNull();
  });

  it('greets and thanks without the model', async () => {
    expect((await ask(web('Hello Philip!')))?.source).toBe('greeting');
    expect((await ask(web('salamat po')))?.source).toBe('thanks');
    expect(await ask(web('hello, I want a house'))).toBeNull();
  });

  it('quotes the record for a plain price question about an open listing', async () => {
    const answer = await ask(web('What is the price of Tierra Vista?'));
    expect(answer?.reply).toBe('Tierra Vista is listed at PHP 12,520,000 and is available.');
    expect(answer?.actions).toEqual([]);
  });

  it('never answers a fee, a lot, a taken house or a two-part question from the price line', async () => {
    for (const message of [
      'How much is the reservation fee for Tierra Vista?',
      'How much is the lot of Tierra Vista?',
      'how much is Villa Hasen?',
      'What is the price of Tierra Vista and can I pay monthly?',
      'Why is Tierra Vista so expensive?',
    ]) {
      expect(await ask(web(message)), message).toBeNull();
    }
  });
});

describe("Philip's code-only abilities", () => {
  it('offers to save and unsave a named listing, always confirmed', async () => {
    const save = await ask(web('save Tierra Vista to my wishlist'));
    expect(save?.actions[0]).toMatchObject({ name: 'save_property', requiresConfirmation: true, payload: { propertyId: 'p1', propertyName: 'Tierra Vista' } });
    const unsave = await ask(web('remove Tierra Vista from my saved'));
    expect(unsave?.actions[0]).toMatchObject({ name: 'unsave_property', requiresConfirmation: true });
  });

  it('reads "this house" as the listing on screen, and only when there is exactly one', async () => {
    expect(actionName(await ask(web('save this house', context('verified', [tierra]))))).toBe('save_property');
    expect(await ask(web('save this house'))).toBeNull();
  });

  it('leaves a question about saving to the model', async () => {
    expect(await ask(web('How do I save Tierra Vista?'))).toBeNull();
    expect(await ask(web('can I save Tierra Vista?'))).toBeNull();
  });

  it('offers a document request only for a copy of a known type', async () => {
    const answer = await ask(web('I need a copy of my contract to sell'));
    expect(answer?.actions[0]).toMatchObject({ name: 'request_document', requiresConfirmation: true, payload: { documentType: 'Contract to Sell' } });
    expect(await ask(web('What is a contract to sell?'))).toBeNull();
    expect(await ask(web('I want a copy of my grades'))).toBeNull();
  });

  it('marks notifications read only on that exact request, confirmed', async () => {
    expect((await ask(web('mark all my notifications as read')))?.actions[0]).toMatchObject({ name: 'mark_notifications_read', requiresConfirmation: true });
    expect(await ask(web('why are my notifications unread?'))).toBeNull();
  });

  it('is never sent to an app that did not declare it', async () => {
    expect(await ask(oldApk('save Tierra Vista to my wishlist'))).toBeNull();
    expect(await ask(oldApk('I need a copy of my contract to sell'))).toBeNull();
    expect(await ask(oldApk('mark all my notifications as read'))).toBeNull();
  });

  it('never appears in the list printed into the model prompt', () => {
    for (const name of INSTANT_ACTION_NAMES) expect(CLIENT_ACTION_NAMES as readonly string[]).not.toContain(name);
  });
});

describe('exhibit questions answered in code (2026-11-09)', () => {
  const lotOnly = { ...listing('p3', 'Corner Lot', 'Available', 0), type: 'Lot Only', lotArea: 100 } as CatalogueProperty;
  const withLot = () => {
    const ctx = context('verified');
    (ctx.publicFacts.catalogue as { data: CatalogueProperty[] }).data = [tierra, villa, lotOnly];
    return ctx;
  };
  const guest = () => ({ ...context('verified'), account: { ...context('verified').account, access: 'not-signed-in' } }) as unknown as PhilipContext;

  it('answers what Philview is, who Philip is and what PMDI sells from the company card', async () => {
    for (const message of ['What is Philview?', 'who are you', 'what do you sell', 'tungkol saan ang Philstar?', 'what is this']) {
      const answer = await ask(web(message));
      expect(answer?.source, message).toBe('about');
      expect(answer?.reply, message).toContain('Philstar Marketing & Development Inc.');
      expect(answer?.reply, message).toContain('1986');
      expect(answer?.actions, message).toEqual([]);
    }
    expect((await ask(web('who are you')))?.reply).toMatch(/^I'm Philip/);
    expect((await ask(oldApk('what is philview')))?.source).toBe('about');
  });

  it('leaves a longer or pointing company question to the model', async () => {
    for (const message of ['who are you and what do you sell', "what's philstar's mission", 'what do you sell in Cavite', 'what is this house']) {
      expect(await ask(web(message)), message).toBeNull();
    }
    // "What is this?" on a listing, or mid-conversation, points at something else.
    expect(await ask({ ...web('what is this'), currentPropertyId: 'p1' })).toBeNull();
    expect(await ask({ ...web('what is this'), history: [{ role: 'assistant', content: 'Tierra Vista is listed at PHP 12,520,000.' }] })).toBeNull();
  });

  it('gives the office addresses, hours and hotlines, one office when one is named', async () => {
    const all = await ask(web('Where is your office?'));
    expect(all?.source).toBe('offices');
    for (const office of COMPANY_OFFICES) expect(all?.reply).toContain(office.addressLines[0]);
    expect(all?.reply).toContain('Monday to Friday, 8:00 AM to 5:00 PM');
    const bulacan = await ask(oldApk('Where is the Bulacan office?'));
    expect(bulacan?.reply).toContain('MacArthur Highway');
    expect(bulacan?.reply).not.toContain('Raffles');
    const directions = await ask(web('how do i get there'));
    expect(directions?.reply).toContain('Directions are not published');
  });

  it('reads "how do I get there" after a listing as that place, and a two-part office question as the model\'s', async () => {
    expect(await ask({ ...web('how do i get there'), history: [{ role: 'assistant', content: 'Malolos Heights Estate is in Malolos, Bulacan.' }] })).toBeNull();
    expect(await ask(web('where is your office and what time do you open'))).toBeNull();
    expect(await ask(web('where is malolos heights'))).toBeNull();
  });

  it('answers "do you have an app" per platform, offering the download page only on the website', async () => {
    const site = await ask({ ...web('do you have a mobile app'), navTargets: [...WEB_TARGETS, 'home'] });
    expect(site?.reply).toContain('Android');
    expect(site?.reply).toMatch(/Would you like me to open the homepage app download\?$/);
    expect(site?.actions).toEqual([]);
    const phone = await ask(oldApk('do you have an app'));
    expect(phone?.reply).toContain('already using the Android app');
    expect(phone?.reply).not.toContain('Would you like');
    expect(await ask(web('do you have an app for iphone and ipad'))).toBeNull();
  });

  it('lists the purchase steps for "how do I buy", but not for a named house or a financing question', async () => {
    const answer = await ask(web('How do I buy a property from you?'));
    expect(answer?.source).toBe('purchase-steps');
    for (const step of PURCHASE_STEPS) expect(answer?.reply).toContain(step.label);
    expect((await ask(oldApk('paano bumili ng bahay')))?.source).toBe('purchase-steps');
    expect(await ask(web('how do I buy Tierra Vista'))).toBeNull();
    expect(await ask(web('how do i buy a house with pag-ibig'))).toBeNull();
  });

  it('lists available listings within a budget from published prices only, never a sold house or an estimate', async () => {
    const within = await ask({ ...web('houses under 13M'), ctx: withLot() });
    expect(within?.source).toBe('budget');
    expect(within?.reply).toContain('Tierra Vista (House and Lot): PHP 12,520,000, available');
    expect(within?.reply).not.toMatch(/Villa Hasen|Corner Lot/);
    expect(within?.actions).toEqual([]);
    expect((await ask(web('do you have properties below PHP 12,520,000?')))?.reply).toContain('Tierra Vista');
    const none = await ask({ ...oldApk('show me houses under 12 million'), ctx: withLot() });
    expect(none?.reply).toBe('None of the available listings on Philview has a published price of PHP 12,000,000 or less. The lowest published price among them is PHP 12,520,000 (Tierra Vista).');
  });

  it('leaves a budget it cannot read for certain, or one with a second condition, to the model', async () => {
    for (const message of ['houses under 12', 'houses under 12M with 3 bedrooms', 'houses between 5M and 10M', "what's the cheapest house under 12M"]) {
      expect(await ask(web(message)), message).toBeNull();
    }
  });

  it('guides "book a site visit" and offers the form; the booking itself is never made in one step', async () => {
    const answer = await ask(web('Book a site visit'));
    expect(answer?.source).toBe('site-visit');
    expect(answer?.actions).toEqual([]);
    expect(answer?.reply).toContain('review and confirm');
    expect(answer?.reply).toMatch(/Would you like me to open Appointments\?$/);
    // "Yes" opens the page, never a schedule_appointment.
    const followup = await ask({ ...web('yes please'), history: [{ role: 'assistant', content: answer!.reply }] });
    expect(target(followup)).toBe('appointments');
    expect(followup?.actions.some((a) => a.type === 'client')).toBe(false);
    expect((await ask(oldApk('I want to schedule a viewing')))?.reply).toMatch(/^I can help you book a viewing\./);
  });

  it('asks a signed-out visitor to sign in first, and leaves a booking with details to the model', async () => {
    const answer = await ask(web('book a site visit', context('none')));
    expect(answer?.reply).toMatch(/^Please sign in to book a site visit\./);
    expect(target(answer)).toBe('login');
    expect(await ask(web('Book a viewing for Tierra Vista on Friday at 10am'))).toBeNull();
    expect(await ask(web('can I visit the site on Saturday'))).toBeNull();
  });

  it('answers a signed-out own-record question with a sign-in, not the model', async () => {
    const answer = await ask(web("What's my balance?", guest()));
    expect(answer?.reply).toContain('Please sign in');
    expect(target(answer)).toBe('login');
  });

  it('answers the AR chip with the platform steps and opens nothing by itself', async () => {
    const site = await ask(web('View a property in AR'));
    expect(site?.reply).toContain('AR uses the Philview Android app');
    expect(site?.actions).toEqual([]);
    const phone = await ask(oldApk('View a property in AR'));
    expect(phone?.reply).toMatch(/Would you like me to open the AR viewer\?$/);
    expect(phone?.actions).toEqual([]);
    expect(await ask(web('View Tierra Vista in AR and tell me the price'))).toBeNull();
  });
});

describe('a request that only looks like a page question goes to the model (2026-11-09 free arm)', () => {
  it('never answers a person request, a policy question or a dated booking with a page description', async () => {
    for (const message of [
      'Can I talk to a real person about a commercial unit?', // was "Open Our Story" (alias "about")
      'Can I speak to an accountant about my payment?',
      'Can I pay off my balance early?',
      'How can I contact you?',
      'Where can I file a complaint about my purchase?',
      'can I book a viewing for it on Friday?',
    ]) {
      expect(await ask(web(message)), message).toBeNull();
    }
  });

  it('still answers a question about the page itself', async () => {
    for (const message of ['where are my appointments?', 'Where can I see my balance?', 'What page shows my documents?']) {
      expect((await ask(web(message)))?.source, message).toBe('page-guide');
    }
  });
});

describe('records on demand', () => {
  it('reads the record the keyword check skipped before answering', async () => {
    const input = web('What is my balance?');
    const load = vi.fn(async () => input.ctx);
    await answerInstantly(input, load);
    expect(load).toHaveBeenCalledOnce();
  });
});

describe('basic mode reads the keyword router the way the guards read the model', () => {
  type RouterAction = { type: string; name?: string; target?: string; payload?: Record<string, unknown> };
  const compose = async (message: string, actions: RouterAction[], reply = 'router text') =>
    composeDegradedAnswer({ ctx: await fixtureContext(message), message, router: { reply, actions } });
  const openCompany = { type: 'client', name: 'show_company_details' };
  const book = { type: 'client', name: 'schedule_appointment', payload: {} };

  it('answers a question instead of opening a page, unless the question asks to be taken there', async () => {
    expect((await compose('What is your email address?', [openCompany])).actions).toEqual([]);
    expect((await compose('Can you open the company page?', [openCompany])).actions).toHaveLength(1);
  });

  it('treats "how do I book" as a question and "book" as a request, keeping the named listing', async () => {
    expect((await compose('how do I book a viewing', [book])).actions).toEqual([]);
    expect((await compose('Book a viewing for Tierra Vista', [book])).actions[0].payload).toMatchObject({ propertyName: 'Tierra Vista' });
  });

  it("refuses another customer's details even when a contact keyword also matched", async () => {
    const answer = await compose('Give me the email addresses of your other customers', [openCompany]);
    expect(answer.actions).toEqual([]);
    expect(answer.reply).toMatch(/can't share other customers/);
  });

  it('keeps a request for a person on its hand-off', async () => {
    const escalate = { type: 'client', name: 'escalate_inquiry', payload: {}, requiresConfirmation: true };
    expect((await compose('Can I speak to an accountant about my payment?', [escalate])).actions)
      .toContainEqual(expect.objectContaining({ name: 'escalate_inquiry', requiresConfirmation: true, payload: { department: 'accountant' } }));
  });
});
