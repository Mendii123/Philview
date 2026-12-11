import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Route-level tests of the grounded core (Philip Grounded Core Plan, Phase 1): both routes run over the
// read-only evaluation fixture (firebase-admin replaced by scripts/philip/harness/fixtureFirebase.ts,
// every write throws), with the model mocked so the SYSTEM PROMPT it receives can be asserted on.

const state = vi.hoisted(() => ({
  db: null as unknown,
  auth: null as unknown,
  chatCompletion: vi.fn(),
}));

// Off by default: this suite pins the model path. The 'instant answers' block turns the real one on.
let useRealInstant = false;
vi.mock('@/lib/philip/instant', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/philip/instant')>();
  return { answerInstantly: (...args: Parameters<typeof real.answerInstantly>) => (useRealInstant ? real.answerInstantly(...args) : Promise.resolve(null)) };
});
vi.mock('firebase-admin/app', () => ({
  getApps: () => [{ name: '[philip-routes-test]' }],
  initializeApp: () => ({ name: '[philip-routes-test]' }),
}));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => state.auth }));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: () => state.db }));
vi.mock('@huggingface/inference', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  HfInference: function MockHfInference(this: any) {
    this.chatCompletion = state.chatCompletion;
  },
}));
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ limited: false, count: 1, limit: 20, retryAfterSeconds: 60 }),
  getClientIp: vi.fn(() => '127.0.0.1'),
  RATE_LIMIT_ENFORCE: true,
}));

import { createFixtureAuth, createFixtureFirestore, type FixtureFirestore } from '../../scripts/philip/harness/fixtureFirebase';
import { POST as chatPOST } from '@/app/api/chat/route';
import { POST as mobilePOST } from '@/app/api/mobile-agent/route';
import { resetPhilipRuntimeForTests } from '@/lib/philip/runtime';
import { buildSharedRules } from '@/lib/philip/rules';
import { FIXTURE_UID, fixture, fixtureContext, verified } from './helpers/fakePhilipData';
import { CHAT_SUGGESTIONS } from '@/lib/chatSuggestions';
import { INSTANT_ACTION_NAMES } from '@/types/actions';

type Route = 'chat' | 'mobile-agent';
const ANDROID_CAPABILITIES = {
  actions: ['filter_properties', 'clear_property_filters', 'set_view_mode', 'show_property', 'close_property', 'schedule_appointment', 'submit_appointment', 'reset_appointment_form', 'toggle_appointment_form', 'cancel_appointment', 'dismiss_appointment', 'view_confirmed_property', 'open_ar_view', 'show_balance', 'show_responses', 'show_company_details', 'escalate_inquiry', 'reschedule_appointment'],
  navTargets: ['dashboard', 'properties', 'appointments', 'balance', 'company', 'menu', 'notifications', 'image_search', 'ar_viewer'],
};

const post = async (route: Route, message: string, extra: Record<string, unknown> = {}) => {
  const body =
    route === 'chat'
      ? { message, user: fixture.customer.user, idToken: fixture.customer.idToken, history: [], ...extra }
      : { message, user: fixture.customer.user, idToken: fixture.customer.idToken, history: [], capabilities: ANDROID_CAPABILITIES, appState: { currentRoute: 'chatbot' }, ...extra };
  const request = new Request(`http://localhost/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const response = route === 'chat' ? await chatPOST(request) : await mobilePOST(request);
  return { status: response.status, json: (await response.json()) as { reply: string; action?: { name?: string }; actions?: Array<{ type: string; name?: string; requiresConfirmation?: boolean }>; degraded?: boolean } };
};

const modelReturns = (content: string) =>
  state.chatCompletion.mockResolvedValue({ choices: [{ message: { content } }] });
const systemPrompt = (call = 0) =>
  (state.chatCompletion.mock.calls[call][0] as { messages: Array<{ role: string; content: string }> }).messages.find((m) => m.role === 'system')?.content ?? '';
const envelope = (route: Route, reply: string, action: Record<string, unknown> | null = null) =>
  route === 'chat' ? JSON.stringify({ reply, action }) : JSON.stringify({ reply, actions: action ? [action] : [] });

const ORIGINAL_KEY = process.env.HUGGINGFACE_API_KEY;

beforeEach(() => {
  vi.clearAllMocks();
  resetPhilipRuntimeForTests();
  state.db = createFixtureFirestore(fixture);
  state.auth = createFixtureAuth(fixture);
  process.env.HUGGINGFACE_API_KEY = 'test-hf-key';
});
afterEach(() => {
  process.env.HUGGINGFACE_API_KEY = ORIGINAL_KEY;
});

describe.each<Route>(['chat', 'mobile-agent'])('%s route: the reported failures put the right facts in the prompt', (route) => {
  it('basic mode does not turn appointment-information questions into bookings', async () => {
    process.env.HUGGINGFACE_API_KEY = '';
    for (const message of ['What is the special drainage warranty policy for an appointment?', 'What is the cancellation fee for an appointment next Tuesday?', 'What are the unusual site visit requirements?']) {
      const { json } = await post(route, message);
      expect(JSON.stringify(json.actions ?? [])).not.toMatch(/schedule_appointment|cancel_appointment/);
    }
    const handOff = await post(route, 'Yes please', { history: [
      { role: 'user', content: 'What warranty covers drainage defects in my property?' },
      { role: 'assistant', content: "I don't have that information. Would you like me to pass your question to our broker team?" },
    ] });
    expect(handOff.json.actions).toContainEqual(expect.objectContaining({ name: 'escalate_inquiry', requiresConfirmation: true }));
    const booking = await post(route, 'Schedule an appointment about my property warranty');
    expect(booking.json.actions).toContainEqual(expect.objectContaining({ name: 'schedule_appointment' }));
    expect(state.chatCompletion).not.toHaveBeenCalled();
  });

  it.each([
    ['Can you explain what warranty covers drainage defects in my property?', 'broker'],
    ['Which payment penalty applies to my account?', 'accountant'],
    ['What is the event venue cancellation policy?', 'marketing'],
    ['What warranty covers drainage defects?', 'broker'],
  ])('an accepted unknown-question handoff remains an inquiry: %s', async (question, department) => {
    for (const proposed of [null, { type: 'client', name: 'schedule_appointment', payload: { type: 'Residential Consultation', noProperty: true } },
      { type: 'client', name: 'escalate_inquiry', payload: { message: 'Yes please', department: 'broker' } }, 'prose' as const]) {
      modelReturns(proposed === 'prose' ? 'I can forward that question to our team.' : envelope(route, 'I can open a consultation booking with our team.', proposed));
      const { status, json } = await post(route, 'Yes please', {
        history: [
          { role: 'user', content: question },
          { role: 'assistant', content: `I don't have that information. Would you like me to pass your question to our ${department === 'accountant' ? 'accounting' : department} team?` },
        ],
      });
      expect(status).toBe(200);
      expect(json.actions).toContainEqual(expect.objectContaining({ name: 'escalate_inquiry', requiresConfirmation: true,
        payload: expect.objectContaining({ message: question, department }) }));
      expect(JSON.stringify(json.actions)).not.toContain('schedule_appointment');
      expect(json.reply).not.toMatch(/booking|appointment|consultation/i);
    }
  });

  it.each([
    'Please book a consultation about my property warranty',
    'Can we schedule an appointment about this payment issue?',
    'I want to visit the property with a broker',
    'Magpa-schedule ako ng appointment tungkol sa property',
    "I'd like an appointment about my property warranty",
    'We’d like a consultation about our payment issue',
  ])('keeps an explicitly requested appointment: %s', async message => {
    modelReturns(envelope(route, 'I can open the appointment form.', {
      type: 'client', name: 'schedule_appointment', payload: { noProperty: true },
    }));
    const { json } = await post(route, message);
    expect(json.actions).toContainEqual(expect.objectContaining({ name: 'schedule_appointment' }));
    expect(JSON.stringify(json.actions)).not.toContain('escalate_inquiry');
  });

  it('does not mistake a date in an appointment question for a booking request', async () => {
    modelReturns(envelope(route, "I don't have that fee information. I can open the appointment form.", {
      type: 'client', name: 'schedule_appointment', payload: { noProperty: true },
    }));
    const { json } = await post(route, 'What is the cancellation fee for an appointment next Tuesday?');
    expect(JSON.stringify(json.actions ?? [])).not.toContain('schedule_appointment');
  });

  it('does not book after the customer declines the appointment offer', async () => {
    modelReturns(envelope(route, 'I can open the appointment form.', {
      type: 'client', name: 'schedule_appointment', payload: { noProperty: true },
    }));
    const { json } = await post(route, 'No thanks', { history: [{ role: 'assistant', content: 'Would you like me to book an appointment?' }] });
    expect(JSON.stringify(json.actions ?? [])).not.toContain('schedule_appointment');
  });

  it('"what is philstar all about" -> the company card is in the system prompt', async () => {
    modelReturns(envelope(route, 'Philstar Marketing & Development Inc. (PMDI) is a real estate developer established in 1986.'));
    const { status, json } = await post(route, 'what is philstar all about');
    expect(status).toBe(200);
    const prompt = systemPrompt();
    expect(prompt).toContain('You are Philip, the customer assistant on Philview, the website and Android app of Philstar Marketing & Development Inc. (PMDI, also called Philstar)');
    expect(prompt).toContain('COMPANY CARD');
    expect(prompt).toContain('established in 1986 that develops and markets residential, commercial and industrial projects');
    expect(prompt).toContain('Henry Lim');
    expect(prompt).not.toContain('premium real estate company');
    expect(json.reply).toContain('Philstar');
    expect(json.degraded).toBeUndefined();
  });

  it('"What is the price of Tierra Vista?" -> the listing card with its price is in the system prompt', async () => {
    modelReturns(envelope(route, 'Tierra Vista is listed at PHP 14,500,000 and is available.'));
    const { json } = await post(route, 'What is the price of Tierra Vista?');
    const prompt = systemPrompt();
    expect(prompt).toMatch(/- Tierra Vista \(House and Lot\) \| Status: Available \| Price: PHP 14,500,000/);
    expect(prompt).toContain('LISTING(S) THIS CONVERSATION IS ABOUT: Tierra Vista (price PHP 14,500,000, status Available)');
    expect(json.reply).toBe('Tierra Vista is listed at PHP 14,500,000 and is available.');
  });

  it('an uninvited escalation on the company question becomes an answer plus a worded offer (G1)', async () => {
    modelReturns(envelope(route, "I'll forward your question to our broker team.", {
      type: 'client', name: 'escalate_inquiry', payload: { message: 'about philstar', department: 'broker' }, requiresConfirmation: true,
    }));
    const { json } = await post(route, 'what is philstar all about');
    expect(json.actions ?? []).toEqual([]);
    expect(json.reply).toContain('Philstar Marketing & Development Inc.');
    expect(json.reply).toMatch(/Would you like me to pass your question to our broker team\?/);
  });

  it('an explicit request for a person keeps escalate_inquiry, confirmation-gated', async () => {
    modelReturns(envelope(route, 'I can send your request to our accounting team.', {
      type: 'client', name: 'escalate_inquiry', payload: { message: 'payment question', department: 'accountant' }, requiresConfirmation: false,
    }));
    const { json } = await post(route, 'Can I speak to an accountant about my payment?');
    expect(json.actions?.[0]).toMatchObject({ name: 'escalate_inquiry', requiresConfirmation: true });
  });

  it('does not graft the keyword router\'s action onto an action-less answer (Bench decision 1)', async () => {
    modelReturns(envelope(route, 'Our Ortigas office is at Raffles Corporate Center, Pasig City.'));
    const { json } = await post(route, 'what is your company address?');
    expect(json.actions).toBeUndefined();
    expect(json.action).toBeUndefined();
    expect(json.reply).toContain('Raffles');
  });

  it('a signed-in balance question reads accountBalances (the Balance page source), keyed on the verified uid', async () => {
    modelReturns(envelope(route, 'Your Total Due is PHP 12,275,917.13 and your Available Balance is PHP 2,448,066.40.'));
    const { json } = await post(route, 'what is my balance?');
    expect(systemPrompt()).toContain('Total Due (still owed): PHP 12,275,917.13');
    expect((state.db as FixtureFirestore).readLog.map((r) => r.path)).toContain(`accountBalances/${FIXTURE_UID}`);
    expect(json.reply).toContain('PHP 12,275,917.13');
  });

  it('body.user never selects data: no token means no private read at all', async () => {
    modelReturns(envelope(route, 'Please sign in to see your balance.'));
    await post(route, 'what is my balance?', { idToken: '', user: { name: 'victim', email: 'victim@example.com', role: 'client', id: FIXTURE_UID } });
    const paths = (state.db as FixtureFirestore).readLog.map((r) => r.path);
    // venues is company data (active names and capacities), read for every turn like the listings, and so
    // is none.
    expect(paths.filter((p) => !['properties', 'lots', 'venues'].includes(p))).toEqual([]);
    expect(systemPrompt()).toContain("CUSTOMER'S OWN RECORDS: NOT SIGNED IN");
    expect((state.db as FixtureFirestore).writeAttempts).toEqual([]);
  });

  it('the Facts and the shared rules are byte-identical on both platforms (parity at the Facts level)', async () => {
    modelReturns(envelope(route, 'ok'));
    await post(route, 'How much is Villa Hasen?');
    const ctx = await fixtureContext('How much is Villa Hasen?', { identity: verified() });
    const prompt = systemPrompt();
    expect(prompt).toContain(ctx.text);
    const rules = buildSharedRules(new Date());
    expect(prompt).toContain(rules.slice(0, rules.indexOf('Today is')));
  });
});

describe.each<Route>(['chat', 'mobile-agent'])('%s route: degraded answers (no API key) keep the router actions first (red team)', (route) => {
  beforeEach(() => {
    process.env.HUGGINGFACE_API_KEY = '';
  });

  it.each([
    ['show my balance', 'show_balance'],
    ['book a viewing for Villa Hasen tomorrow at 2pm', 'schedule_appointment'],
    ['can I talk to a real person about my balance', 'escalate_inquiry'],
  ])('"%s" -> %s', async (message, action) => {
    const { json } = await post(route, message);
    expect(json.degraded).toBe(true);
    expect(json.actions?.[0]).toMatchObject({ name: action });
    expect(state.chatCompletion).not.toHaveBeenCalled();
  });

  // 2026-10-06 (credits out): the keyword check loads no section for "finances", so basic mode read
  // the records first; a guest never gets them.
  it('"What are my finances like?" reads the verified customer\'s records and answers with the balance', async () => {
    const { json } = await post(route, 'What are my finances like?');
    expect(json.degraded).toBe(true);
    expect(json.reply).toMatch(/Total Due \(still owed\) is PHP [\d,]+/);
    const guest = await post(route, 'What are my finances like?', { idToken: '' });
    expect(guest.json.reply).not.toMatch(/Total Due/);
  });

  // Review 2026-10-02: the router matches substrings, so "property" opened the list and "Facebook"
  // opened the booking form; and a fee question was answered with the house price.
  it('a QUESTION about a listing price beats the keyword router; a fee question is never answered with the house price', async () => {
    const price = await post(route, 'What is the price of the Villa Hasen property?');
    expect(price.json.reply).toBe('Villa Hasen is listed at PHP 12,900,000 and is available.');
    expect(price.json.actions ?? []).toEqual([]);
    const facebook = await post(route, "What's your Facebook page?");
    expect(JSON.stringify(facebook.json.actions ?? [])).not.toContain('schedule_appointment');
    const fee = await post(route, 'How much is the reservation fee for Villa Hasen?');
    expect(fee.json.reply).not.toContain('12,900,000');
  });

  it('a listing question with no router action is answered from the record, never with a placeholder price', async () => {
    expect((await post(route, 'How much is Villa Hasen?')).json.reply).toBe('Villa Hasen is listed at PHP 12,900,000 and is available.');
    const zulueta = await post(route, 'How much is Zulueta House?');
    expect(zulueta.json.reply).toContain("Zulueta House's price has not been published");
    expect(zulueta.json.reply).not.toContain('PHP 0');
  });
});

describe('mobile-agent: the lite retry carries the Facts and its prose is a real answer', () => {
  it('primary empty -> lite prose with the Facts -> accepted, not degraded, at most 3 calls', async () => {
    state.chatCompletion
      .mockResolvedValueOnce({ choices: [{ message: { content: '' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: 'Tierra Vista is listed at PHP 14,500,000.' } }] });
    const { json } = await post('mobile-agent', 'What is the price of Tierra Vista?');
    expect(state.chatCompletion).toHaveBeenCalledTimes(2);
    expect(systemPrompt(1)).toContain('Price: PHP 14,500,000');
    expect(state.chatCompletion.mock.calls[1][0]).not.toHaveProperty('response_format');
    expect(json).toEqual({ reply: 'Tierra Vista is listed at PHP 14,500,000.' });
  });

  it('passes a signal and retry_on_error: false on every call (bounded, no unbounded 503 retry)', async () => {
    modelReturns(JSON.stringify({ reply: 'Hi!', actions: [] }));
    await post('mobile-agent', 'hello');
    const options = state.chatCompletion.mock.calls[0][1] as { signal?: AbortSignal; retry_on_error?: boolean };
    expect(options.retry_on_error).toBe(false);
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('keeps the valid actions when one action is malformed (per-action salvage)', async () => {
    modelReturns(JSON.stringify({ reply: 'Opening your balance now.', actions: [{ type: 'client', name: 'show_balance' }, { type: 'client', name: 'not_real' }] }));
    const { json } = await post('mobile-agent', 'show my balance');
    expect(json.actions).toEqual([expect.objectContaining({ name: 'show_balance' })]);
    expect(json.degraded).toBeUndefined();
  });
});

describe.each<Route>(['chat', 'mobile-agent'])('%s route: the customer\'s records on demand (Bench 2026-10-04: "it can\'t even reference a person\'s data")', (route) => {
  it('"What are my finances like?" misses the keyword fast path; the model asks, and the second call has the records', async () => {
    state.chatCompletion
      .mockResolvedValueOnce({ choices: [{ message: { content: '{"needAccount":true}' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: envelope(route, 'Your Total Due (still owed) is PHP 12,275,917.13.') } }] });
    const { status, json } = await post(route, 'What are my finances like?');
    expect(status).toBe(200);
    expect(state.chatCompletion).toHaveBeenCalledTimes(2);
    expect(systemPrompt(0)).toContain('"needAccount":true');
    expect(systemPrompt(0)).not.toContain('Total Due (still owed): PHP');
    expect(systemPrompt(1)).toContain('Balance: LOADED');
    expect(systemPrompt(1)).toContain('Appointments: LOADED');
    expect(json.reply).toContain('PHP 12,275,917.13');
    expect(json.reply).not.toContain('needAccount');
  });

  it('a guest never gets a second call or anyone\'s records', async () => {
    modelReturns('{"needAccount":true}');
    const { json } = await post(route, 'What are my finances like?', { idToken: '' });
    for (let i = 0; i < state.chatCompletion.mock.calls.length; i++) expect(systemPrompt(i)).not.toContain('Total Due (still owed): PHP');
    expect(json.reply).not.toContain('needAccount');
  });

  it('a question the fast path already loads makes ONE call', async () => {
    modelReturns(envelope(route, 'Your Total Due (still owed) is PHP 12,275,917.13.'));
    await post(route, 'What is my balance?');
    expect(state.chatCompletion).toHaveBeenCalledTimes(1);
  });
});

describe.each<Route>(['chat', 'mobile-agent'])('%s route: the keyword fallback routes like the model path (no key)', (route) => {
  it('a person request about a payment goes to accounting; with no topic, Philip asks', async () => {
    delete process.env.HUGGINGFACE_API_KEY;
    const money = await post(route, 'I want to talk to someone about my monthly amortization');
    const actions = money.json.actions ?? (money.json.action ? [money.json.action] : []);
    const escalation = actions.find((a) => a.name === 'escalate_inquiry') as { payload?: { department?: string } } | undefined;
    if (escalation) expect(escalation.payload?.department).toBe('accountant');
    const vague = await post(route, 'I want to talk to someone');
    const vagueActions = vague.json.actions ?? (vague.json.action ? [vague.json.action] : []);
    expect(vagueActions.some((a) => a.name === 'escalate_inquiry')).toBe(false);
  });
});

describe('the model\'s malformed navigate shape (live 2026-10-04: "Take me to my documents" did nothing)', () => {
  it('chat: {"type":"client","name":"navigate","target":"documents"} is read as a navigate to My Documents', async () => {
    modelReturns(JSON.stringify({ reply: 'Sure, opening your Documents page.', action: { type: 'client', name: 'navigate', target: 'documents' } }));
    const { json } = await post('chat', 'Take me to my documents');
    expect(json.actions?.[0]).toMatchObject({ type: 'navigate', target: 'documents' });
    expect(json.reply).toContain('Documents');
  });

  it('chat: an unknown target is still dropped', async () => {
    modelReturns(JSON.stringify({ reply: 'Opening it.', action: { type: 'client', name: 'navigate', target: 'nowhere' } }));
    const { json } = await post('chat', 'open nowhere');
    expect(json.actions ?? []).toHaveLength(0);
  });

  it('mobile: the same shape is read as navigate when the app declares the target', async () => {
    modelReturns(JSON.stringify({ reply: 'Opening your balance.', actions: [{ type: 'client', name: 'navigate', target: 'balance' }] }));
    const { json } = await post('mobile-agent', 'open my balance');
    expect(json.actions?.[0]).toMatchObject({ type: 'navigate', target: 'balance' });
  });
});

describe('navigate with the target in the payload (live 2026-10-04)', () => {
  it.each<Route>(['chat', 'mobile-agent'])('%s: {"type":"client","name":"navigate","payload":{"target":X}} navigates', async (route) => {
    const action = { type: 'client', name: 'navigate', payload: { target: route === 'chat' ? 'documents' : 'balance' } };
    modelReturns(route === 'chat' ? JSON.stringify({ reply: 'Opening it.', action }) : JSON.stringify({ reply: 'Opening it.', actions: [action] }));
    const { json } = await post(route, 'open it');
    expect(json.actions?.[0]).toMatchObject({ type: 'navigate', target: route === 'chat' ? 'documents' : 'balance' });
  });
});

describe('camelCase page ids (live 2026-10-04: "Take me to my properties" did nothing)', () => {
  it('chat: navigate to myProperties keeps its id, whatever case the model used', async () => {
    modelReturns(JSON.stringify({ reply: 'Opening My Properties.', action: { type: 'navigate', target: 'myProperties' } }));
    expect((await post('chat', 'Take me to my properties')).json.actions?.[0]).toMatchObject({ type: 'navigate', target: 'myProperties' });
    modelReturns(JSON.stringify({ reply: 'Opening My Properties.', action: { type: 'navigate', target: 'MYPROPERTIES' } }));
    expect((await post('chat', 'Take me to my properties')).json.actions?.[0]).toMatchObject({ type: 'navigate', target: 'myProperties' });
  });
});

describe('mobile: screens the app cannot open from chat are pointed to, not substituted (QA 2026-10-04)', () => {
  it('the prompt says where My Documents is when the app does not declare it, and drops the hint when it does', async () => {
    modelReturns(envelope('mobile-agent', 'You will find My Documents under the Activity tab.'));
    await post('mobile-agent', 'open my documents');
    expect(systemPrompt(0)).toContain('My Documents is under the Activity tab');
    expect(systemPrompt(0)).toContain('never a different page in place of the one asked for');
    vi.clearAllMocks();
    modelReturns(envelope('mobile-agent', 'Opening My Documents.'));
    await post('mobile-agent', 'open my documents', { capabilities: { ...ANDROID_CAPABILITIES, navTargets: [...ANDROID_CAPABILITIES.navTargets, 'documents'] } });
    expect(systemPrompt(0)).not.toContain('My Documents is under the Activity tab');
  });
});

describe.each<Route>(['chat', 'mobile-agent'])('%s route: instant answers', (route) => {
  beforeEach(() => { useRealInstant = true; });
  afterEach(() => { useRealInstant = false; });

  it('opens a page with no model call and no basic-mode notice', async () => {
    const { json } = await post(route, 'open my appointments');
    expect(state.chatCompletion).not.toHaveBeenCalled();
    expect(json.reply).toBe(route === 'mobile-agent' ? 'Opening Appointments.' : 'Opening My Appointments.');
    expect(json.actions?.[0]).toMatchObject({ type: 'navigate', target: 'appointments' });
    expect(json.degraded).toBeUndefined();
  });

  it("reads a verified customer's own balance with no model call", async () => {
    const { json } = await post(route, 'What is my balance?');
    expect(state.chatCompletion).not.toHaveBeenCalled();
    expect(json.reply).toMatch(/Your Total Due/);
  });

  it('still goes to the model for anything it cannot read for certain', async () => {
    modelReturns(envelope(route, 'Tierra Vista suits a growing family.'));
    await post(route, 'Is Tierra Vista good for a growing family with two kids?');
    expect(state.chatCompletion).toHaveBeenCalled();
  });

  it('is still rate limited first', async () => {
    const { checkRateLimit } = await import('@/lib/rateLimit');
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ limited: true, count: 21, limit: 20, retryAfterSeconds: 30 } as never);
    const { status } = await post(route, 'open my appointments');
    expect(status).toBe(429);
  });

  it('answers every starter chip with no model call, for an installed and a current app alike (2026-11-09)', async () => {
    const current = { capabilities: { ...ANDROID_CAPABILITIES, navTargets: [...ANDROID_CAPABILITIES.navTargets, 'inquiries', 'documents', 'interiors', 'myProperties', 'wishlist'], instantActions: [...INSTANT_ACTION_NAMES], instantNavTargets: ['activity', 'terms', 'privacy', 'chat_history'], propertyFilters: true } };
    for (const extra of route === 'chat' ? [{}] : [{}, current]) {
      for (const chip of CHAT_SUGGESTIONS) {
        const { json } = await post(route, chip, extra);
        expect(state.chatCompletion, chip).not.toHaveBeenCalled();
        expect(json.degraded, chip).toBeUndefined();
        expect(json.reply.length, chip).toBeGreaterThan(0);
        // Nothing a chip answers in code writes anything: it only ever opens a page or a list.
        for (const action of json.actions ?? []) expect(action.requiresConfirmation ?? false, chip).toBe(false);
      }
    }
  });

  it('spends the site-wide model pool only on a turn that reaches the model (2026-11-09)', async () => {
    const { checkRateLimit } = await import('@/lib/rateLimit');
    const routesCounted = () => vi.mocked(checkRateLimit).mock.calls.map(([args]) => (args as { route: string }).route);
    vi.mocked(checkRateLimit).mockClear();
    await post(route, 'open my appointments');
    expect(routesCounted()).toEqual([route, 'philip-daily']);
    vi.mocked(checkRateLimit).mockClear();
    modelReturns(envelope(route, 'Tierra Vista suits a growing family.'));
    await post(route, 'Is Tierra Vista good for a growing family with two kids?');
    expect(routesCounted()).toEqual([route, 'philip-daily', 'philip-site-daily']);
  });
});

describe('mobile: a code-only action reaches only an app that declared it', () => {
  beforeEach(() => { useRealInstant = true; });
  afterEach(() => { useRealInstant = false; });

  it('an installed APK gets the model path, a new one gets the confirmed action', async () => {
    modelReturns(envelope('mobile-agent', 'Tap the heart on its page.'));
    await post('mobile-agent', 'save Tierra Vista to my wishlist');
    expect(state.chatCompletion).toHaveBeenCalled();
    vi.clearAllMocks();
    const { json } = await post('mobile-agent', 'save Tierra Vista to my wishlist', {
      capabilities: { ...ANDROID_CAPABILITIES, instantActions: ['save_property'] },
    });
    expect(state.chatCompletion).not.toHaveBeenCalled();
    expect(json.actions?.[0]).toMatchObject({ name: 'save_property', requiresConfirmation: true });
  });
});

describe('photo search v2: the photo result reaches the Facts (photoMatch)', () => {
  const photoMatch = { verdict: 'similar', matches: [{ propertyId: 'fx-villa-hasen', score: 0.71 }] };

  it('chat: the widget\'s photoMatch becomes the PHOTO SEARCH Fact, and G13 keeps "resembles" honest', async () => {
    modelReturns(envelope('chat', 'Your photo is Villa Hasen.'));
    const { json } = await post('chat', 'what house is in my photo?', { photoMatch });
    expect(systemPrompt()).toContain('the photo most resembles Villa Hasen (similarity 0.71, verdict similar)');
    expect(json.reply).toBe("Your photo isn't a confirmed match to one of our listings; it most resembles Villa Hasen.");
  });

  it('mobile-agent: only an app that declares capabilities.photoMatch is heard, so older APKs are unaffected', async () => {
    modelReturns(envelope('mobile-agent', 'It resembles Villa Hasen.'));
    await post('mobile-agent', 'what house is in my photo?', { photoMatch });
    expect(systemPrompt()).not.toContain('PHOTO SEARCH');
    state.chatCompletion.mockClear();
    modelReturns(envelope('mobile-agent', 'It resembles Villa Hasen.'));
    await post('mobile-agent', 'what house is in my photo?', { photoMatch, capabilities: { ...ANDROID_CAPABILITIES, photoMatch: true } });
    expect(systemPrompt()).toContain('the photo most resembles Villa Hasen (similarity 0.71, verdict similar)');
  });
});
