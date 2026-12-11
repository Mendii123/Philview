import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Hoist stable mock refs so vi.mock factories can close over them ──────────
const { mockChatCompletion, mockRateLimitEnforce } = vi.hoisted(() => ({
  mockChatCompletion: vi.fn(),
  mockRateLimitEnforce: { value: false },
}));

// ── Firebase Admin mocks ─────────────────────────────────────────────────────
// These suites pin the model and basic-mode paths; philipRoutes.test.ts pins the instant one.
vi.mock('@/lib/philip/instant', () => ({ answerInstantly: async () => null }));
vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({ verifyIdToken: vi.fn() })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({ get: vi.fn() })),
    })),
  })),
}));

// ── HuggingFace mock — must use a regular function so `new HfInference()` works ─
vi.mock('@huggingface/inference', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  HfInference: function MockHfInference(this: any) {
    this.chatCompletion = mockChatCompletion;
  },
}));

// ── MCP SDK — no-op so the route skips real network calls ────────────────────
vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: vi.fn(() => ({ connect: vi.fn(), request: vi.fn() })),
}));
vi.mock('@modelcontextprotocol/sdk/client/streamableHttp.js', () => ({
  StreamableHTTPClientTransport: vi.fn(() => ({ close: vi.fn() })),
}));
vi.mock('@modelcontextprotocol/sdk/types.js', () => ({
  CallToolResultSchema: {},
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ limited: false, count: 1, limit: 20, retryAfterSeconds: 60 }),
  getClientIp: vi.fn(() => '127.0.0.1'),
  get RATE_LIMIT_ENFORCE() {
    return mockRateLimitEnforce.value;
  },
}));

// ── Import route AFTER mocks are registered ──────────────────────────────────
import { POST, buildSystemPrompt, buildLiteSystemPrompt, normalizeActions, fallbackRoute } from '@/app/api/mobile-agent/route';
import { resetPhilipRuntimeForTests } from '@/lib/philip/runtime';

describe('buildSystemPrompt — document guardrail', () => {
  it('instructs Philip not to fabricate policies', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Do not fabricate prices, availability, or policies');
  });

  // DELIBERATE CHANGE (Philip Grounded Core Plan, Phase 1): see the same test in chat-route.test.ts.
  it('grounds requirement answers in the knowledge base and offers to pass on what it does not cover', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Only photocopies of documents can be provided');
    expect(prompt).toContain('ONLY from the "Company knowledge base" section');
    expect(prompt).toContain('offer to pass the question to the relevant staff');
    expect(prompt).not.toContain('escalate to the relevant staff');
    expect(prompt).not.toContain('If that section is absent');
  });

  it('names the company and forbids escalating a question it can answer (new pins)', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Philstar Marketing & Development Inc.');
    expect(prompt).toContain('Never attach escalate_inquiry to a question you can answer');
    expect(prompt).not.toContain('If outside scope, uncertain');
  });

  it('drops the LangChain format-instructions block and promises faqs only when the app declares it', () => {
    const android = buildSystemPrompt({ role: 'client', name: 'Alice' }, undefined, undefined, {
      navTargets: ['dashboard', 'properties', 'company'],
    });
    expect(android).not.toContain('navigate to faqs');
    expect(android).not.toContain('```json');
    expect(buildSystemPrompt({ role: 'client', name: 'Alice' })).toContain('navigate to faqs');
  });
});

describe('buildLiteSystemPrompt — document guardrail (fallback path)', () => {
  it('instructs Philip not to fabricate policies', () => {
    const prompt = buildLiteSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Do not fabricate prices, availability, or policies');
  });

  // DELIBERATE CHANGE (Philip Grounded Core Plan, Phase 1): 'otherwise escalate to staff' became
  // 'otherwise say you do not have that information' (Bench decision 1: answer, then offer).
  it('grounds requirement answers in the knowledge base and says when it does not have the answer', () => {
    const prompt = buildLiteSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('photocopies only');
    expect(prompt).toContain('answer only from the "Company knowledge base" section below when provided');
    expect(prompt).toContain('otherwise say you do not have that information');
    expect(prompt).not.toContain('otherwise escalate to staff');
  });

  it('appends the knowledge block when extraContext is provided', () => {
    const prompt = buildLiteSystemPrompt(
      { role: 'client', name: 'Alice', email: 'alice@test.com' },
      undefined,
      'Company knowledge base (test marker): Q: sample question'
    );
    expect(prompt).toContain('Company knowledge base (test marker): Q: sample question');
  });

  it('lists supported nav targets so it does not deny a feature that actually exists (found live-verifying C15)', () => {
    const prompt = buildLiteSystemPrompt(
      { role: 'client', name: 'Alice', email: 'alice@test.com' },
      { navTargets: ['image_search', 'properties'] }
    );
    expect(prompt).toContain('image_search');
    expect(prompt).toContain('do not tell the user any of these are unavailable');
  });

  it('falls back to the full NAV_TARGETS list when no capabilities are passed', () => {
    const prompt = buildLiteSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('image_search');
  });
});

describe('buildSystemPrompt — quotation guidance (Gap Register: SS9.5 scope alignment)', () => {
  it('tells Philip it can answer quotation questions and never invent figures', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('quotations');
    expect(prompt).toContain('never invent figures');
  });

  it('tells Philip to direct accept/decline to the Balance screen rather than act on it', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('do not attempt to accept/decline it yourself');
  });
});

describe('buildSystemPrompt — multi-action reply phrasing (Gap Register Q11)', () => {
  it('instructs Philip not to let a completed phrase for one action bleed into a still-pending one', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('phrase each part according to that specific action');
    expect(prompt).toContain('show_property + schedule_appointment');
  });

  it('includes a second, structurally different multi-action example so the phrasing rule generalizes beyond one memorized case (Gap Register Q12 symptom 1)', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('browse properties in Quezon City and cancel my upcoming appointment');
    expect(prompt).toContain('"filter_properties"');
    expect(prompt).toContain('"cancel_appointment"');
  });
});

describe('buildSystemPrompt — reschedule disambiguation rule (Gap Register Q8 sub-issue 1)', () => {
  it('tells Philip not to ask which appointment when only one non-cancelled candidate exists', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Only ask "which appointment" before rescheduling');
    expect(prompt).toContain('more than one non-Cancelled appointment');
  });

  it('forbids combining a disambiguation question with the Confirm/Cancel gate in the same reply', () => {
    const prompt = buildSystemPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Never combine a "which appointment" question with the Confirm/Cancel gate');
  });
});

describe('normalizeActions — autoSubmit confirmation override (C13)', () => {
  it('forces requiresConfirmation: true for schedule_appointment with autoSubmit, even when the model explicitly said false', () => {
    const result = normalizeActions([
      {
        type: 'client',
        name: 'schedule_appointment',
        payload: { date: '2026-07-11', time: '14:00', autoSubmit: true },
        requiresConfirmation: false,
      },
    ]);
    expect(result?.[0]?.requiresConfirmation).toBe(true);
  });

  it('does not force confirmation for schedule_appointment without autoSubmit', () => {
    const result = normalizeActions([
      {
        type: 'client',
        name: 'schedule_appointment',
        payload: { date: '2026-07-11' },
        requiresConfirmation: false,
      },
    ]);
    expect(result?.[0]?.requiresConfirmation).toBe(false);
  });
});

describe('normalizeActions — escalate_inquiry confirmation override', () => {
  it('forces requiresConfirmation: true even when the model explicitly said false', () => {
    const result = normalizeActions([
      {
        type: 'client',
        name: 'escalate_inquiry',
        payload: { message: 'Customer disputes a charge.', department: 'accountant' },
        requiresConfirmation: false,
      },
    ]);
    expect(result?.[0]?.requiresConfirmation).toBe(true);
  });
});

describe('normalizeActions — reschedule_appointment confirmation override (roadmap #6)', () => {
  it('forces requiresConfirmation: true even when the model explicitly said false', () => {
    const result = normalizeActions([
      {
        type: 'client',
        name: 'reschedule_appointment',
        payload: { newDate: '2026-07-20', newTime: '15:00' },
        requiresConfirmation: false,
      },
    ]);
    expect(result?.[0]?.requiresConfirmation).toBe(true);
  });
});

describe('fallbackRoute — reschedule routing (roadmap #6)', () => {
  it('routes a reschedule request to reschedule_appointment, not schedule_appointment', () => {
    const result = fallbackRoute('I need to reschedule my appointment to 2026-07-20 at 3pm');
    expect(result.actions?.[0]).toMatchObject({ type: 'client', name: 'reschedule_appointment', requiresConfirmation: true });
  });

  it('still schedules a fresh appointment when "reschedule" is not mentioned', () => {
    const result = fallbackRoute('schedule an appointment tomorrow at 2pm');
    expect(result.actions?.[0]).toMatchObject({ type: 'client', name: 'schedule_appointment' });
  });
});

describe('fallbackRoute — compound request caveat (Gap Register Q10)', () => {
  it('flags that the property-viewing half of a compound request was not handled', () => {
    const result = fallbackRoute('show me Villa Hasen and schedule a viewing appointment for it tomorrow at 2pm');
    expect(result.actions?.[0]).toMatchObject({ type: 'client', name: 'schedule_appointment' });
    expect(result.reply).toContain('one request at a time');
  });

  it('does not add the caveat for a plain scheduling request', () => {
    const result = fallbackRoute('schedule a viewing appointment for a property in Quezon City');
    expect(result.reply).toBe('Opening the appointment form now.');
  });
});

describe('fallbackRoute — escalate_inquiry (Gap Register: AI escalation routing)', () => {
  it('routes an explicit human-escalation request to escalate_inquiry', () => {
    const result = fallbackRoute('can I talk to a real person about my balance');
    expect(result.actions?.[0]).toMatchObject({ type: 'client', name: 'escalate_inquiry', requiresConfirmation: true });
    expect((result.actions?.[0] as { payload?: { department?: string } })?.payload?.department).toBe('accountant');
  });

  it('classifies a venues/events request as department: marketing', () => {
    const result = fallbackRoute('speak with marketing about booking a venue for an event');
    expect((result.actions?.[0] as { payload?: { department?: string } })?.payload?.department).toBe('marketing');
  });
});

describe('fallbackRoute — faqs navigation (Gap Register: SS4.3/SS7.7 system-usage help)', () => {
  it('routes a "how do I use this app" question to the faqs nav target', () => {
    const result = fallbackRoute('how do I use this app');
    expect(result.actions?.[0]).toMatchObject({ type: 'navigate', target: 'faqs' });
  });
});

describe('fallbackRoute — image search keyword coverage', () => {
  it('recognizes "search by uploading a photo" as an image-search request (live-verify repro, 2026-07-12)', () => {
    const result = fallbackRoute('can I search by uploading a photo');
    expect(result.actions?.[0]).toMatchObject({ type: 'navigate', target: 'image_search' });
  });

  it('still recognizes the original keyword phrasings', () => {
    expect(fallbackRoute('open image search').actions?.[0]).toMatchObject({ target: 'image_search' });
    expect(fallbackRoute('use the camera').actions?.[0]).toMatchObject({ target: 'image_search' });
  });
});

describe('POST /api/mobile-agent — degraded mode signal (B2)', () => {
  const ORIGINAL_HF_KEY = process.env.HUGGINGFACE_API_KEY;
  const ORIGINAL_MCP_URL = process.env.MCP_FIREBASE_URL;

  const makeRequest = (overrides: Record<string, unknown> = {}) =>
    new Request('http://localhost/api/mobile-agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: 'show my balance',
        user: { role: 'client', name: 'Alice', email: 'alice@test.com' },
        idToken: '',
        ...overrides,
      }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    resetPhilipRuntimeForTests(); // red team: a cached catalogue must not leak between cases
    process.env.HUGGINGFACE_API_KEY = 'test-hf-key';
    process.env.MCP_FIREBASE_URL = ''; // disable MCP so no real network calls
  });

  afterEach(() => {
    process.env.HUGGINGFACE_API_KEY = ORIGINAL_HF_KEY;
    process.env.MCP_FIREBASE_URL = ORIGINAL_MCP_URL;
  });

  it('marks the response degraded: true when every HF attempt fails and the route falls back to the keyword router', async () => {
    mockChatCompletion.mockRejectedValue(new Error('ProviderApiError: depleted monthly credits'));

    const res = await POST(makeRequest());
    const json = await res.json() as { reply: string; degraded?: boolean };

    expect(res.status).toBe(200);
    expect(json.degraded).toBe(true);
  });

  it('does not mark the response degraded when the model returns valid schema-following output', async () => {
    mockChatCompletion.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify({ reply: 'Hi Alice, here is your balance.', actions: [] }) } }],
    });

    const res = await POST(makeRequest());
    const json = await res.json() as { reply: string; degraded?: boolean };

    expect(res.status).toBe(200);
    expect(json.degraded).toBeUndefined();
  });

  it('marks the no-API-key keyword-router answer degraded: true too (QA #19)', async () => {
    process.env.HUGGINGFACE_API_KEY = '';

    const res = await POST(makeRequest());
    const json = await res.json() as { reply: string; degraded?: boolean };

    expect(res.status).toBe(200);
    expect(typeof json.reply).toBe('string');
    expect(json.degraded).toBe(true);
    // Control: the model was never asked, so this really was the keyword router answering.
    expect(mockChatCompletion).not.toHaveBeenCalled();
  });
});

describe('POST /api/mobile-agent — rate limiting (C25)', () => {
  const ORIGINAL_HF_KEY = process.env.HUGGINGFACE_API_KEY;
  const ORIGINAL_MCP_URL = process.env.MCP_FIREBASE_URL;

  const makeRequest = (overrides: Record<string, unknown> = {}) =>
    new Request('http://localhost/api/mobile-agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: 'show my balance',
        user: { role: 'client', name: 'Alice', email: 'alice@test.com' },
        idToken: '',
        ...overrides,
      }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    resetPhilipRuntimeForTests(); // red team: a cached catalogue must not leak between cases
    process.env.HUGGINGFACE_API_KEY = 'test-hf-key';
    process.env.MCP_FIREBASE_URL = '';
    mockChatCompletion.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify({ reply: 'Hi Alice, here is your balance.', actions: [] }) } }],
    });
  });

  afterEach(() => {
    process.env.HUGGINGFACE_API_KEY = ORIGINAL_HF_KEY;
    process.env.MCP_FIREBASE_URL = ORIGINAL_MCP_URL;
    mockRateLimitEnforce.value = false;
  });

  it('checks the rate limit and still returns a normal response when limited (log-only)', async () => {
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({
      limited: true,
      count: 21,
      limit: 20,
      retryAfterSeconds: 30,
    });

    const res = await POST(makeRequest());

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ route: 'mobile-agent', limit: 20, windowSeconds: 60, identity: 'ip:127.0.0.1' })
    );
    expect(res.status).toBe(200);
  });

  it('returns 429 with a Retry-After header when over limit and enforcement is on', async () => {
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({
      limited: true,
      count: 21,
      limit: 20,
      retryAfterSeconds: 30,
    });

    const res = await POST(makeRequest());

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('30');
    expect(mockChatCompletion).not.toHaveBeenCalled();
  });

  it('past the site-wide daily ceiling the customer still gets an answer, in basic mode, with no model call', async () => {
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockClear();
    checkRateLimitMock
      .mockResolvedValueOnce({ limited: false, count: 3, limit: 20, retryAfterSeconds: 40 })
      .mockResolvedValueOnce({ limited: false, count: 4, limit: 10, retryAfterSeconds: 7200 })
      .mockResolvedValueOnce({ limited: true, count: 16, limit: 15, retryAfterSeconds: 7200 });

    const res = await POST(makeRequest());

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ route: 'philip-site-daily', identity: 'guests', limit: 15, windowSeconds: 86_400, windowOffsetSeconds: 8 * 3600 })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.degraded).toBe(true);
    expect(typeof body.reply).toBe('string');
    expect(mockChatCompletion).not.toHaveBeenCalled();
  });

  it('does not count a caller who is already over their own limit against the site-wide ceiling', async () => {
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockClear();
    checkRateLimitMock.mockResolvedValueOnce({ limited: true, count: 21, limit: 20, retryAfterSeconds: 30 });

    const res = await POST(makeRequest());

    expect(res.status).toBe(429);
    expect(checkRateLimitMock).not.toHaveBeenCalledWith(expect.objectContaining({ route: 'philip-site-daily' }));
  });

  it('does not enforce (200) when the caller is over limit but enforcement is off', async () => {
    mockRateLimitEnforce.value = false;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({
      limited: true,
      count: 21,
      limit: 20,
      retryAfterSeconds: 30,
    });

    const res = await POST(makeRequest());

    expect(res.status).toBe(200);
    expect(mockChatCompletion).toHaveBeenCalled();
  });

  it('still enforces the rate limit even when HUGGINGFACE_API_KEY is unset', async () => {
    process.env.HUGGINGFACE_API_KEY = '';
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({
      limited: true,
      count: 21,
      limit: 20,
      retryAfterSeconds: 45,
    });

    const res = await POST(makeRequest());

    expect(checkRateLimitMock).toHaveBeenCalled();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('45');
  });
});

describe('POST /api/mobile-agent — response_format json_object usage (C15)', () => {
  const ORIGINAL_HF_KEY = process.env.HUGGINGFACE_API_KEY;
  const ORIGINAL_MCP_URL = process.env.MCP_FIREBASE_URL;

  const makeRequest = (overrides: Record<string, unknown> = {}) =>
    new Request('http://localhost/api/mobile-agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: 'can I search by uploading a photo',
        user: { role: 'client', name: 'Alice', email: 'alice@test.com' },
        idToken: '',
        capabilities: { actions: [], navTargets: ['image_search'] },
        ...overrides,
      }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    resetPhilipRuntimeForTests(); // red team: a cached catalogue must not leak between cases
    process.env.HUGGINGFACE_API_KEY = 'test-hf-key';
    process.env.MCP_FIREBASE_URL = '';
  });

  afterEach(() => {
    process.env.HUGGINGFACE_API_KEY = ORIGINAL_HF_KEY;
    process.env.MCP_FIREBASE_URL = ORIGINAL_MCP_URL;
  });

  it('forces JSON mode on the primary structured attempt', async () => {
    mockChatCompletion.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ reply: 'Sure!', actions: [{ type: 'navigate', target: 'image_search' }] }) } }],
    });

    await POST(makeRequest());

    expect(mockChatCompletion).toHaveBeenCalledTimes(1);
    expect(mockChatCompletion.mock.calls[0][0]).toMatchObject({
      response_format: { type: 'json_object' },
    });
  });

  it('does not force JSON mode on the prose-only lite fallback attempt, only on the repair attempt', async () => {
    mockChatCompletion
      .mockResolvedValueOnce({ choices: [{ message: { content: '' } }] }) // primary attempt: empty
      .mockResolvedValueOnce({
        choices: [{ message: { content: 'Sure, you can upload a photo to search for properties.' } }],
      }); // lite fallback attempt: deliberately prose, per buildLiteSystemPrompt's design

    await POST(makeRequest());

    expect(mockChatCompletion).toHaveBeenCalledTimes(2);
    expect(mockChatCompletion.mock.calls[0][0]).toMatchObject({ response_format: { type: 'json_object' } });
    expect(mockChatCompletion.mock.calls[1][0]).not.toHaveProperty('response_format');
  });
});

describe('fallbackRoute — knowledge base answers (LLM-down path)', () => {
  it('answers payment-plan policy questions from the FAQ instead of opening balance', () => {
    const result = fallbackRoute('Does PMDI offer payment plans?');
    expect(result.reply).toContain('financing options');
    expect(result.actions).toBeUndefined();
  });

  it('still routes real balance requests to show_balance (knowledge must not hijack actions)', () => {
    const result = fallbackRoute('show my balance');
    expect(result.actions?.[0]).toMatchObject({ type: 'client', name: 'show_balance' });
  });
});
