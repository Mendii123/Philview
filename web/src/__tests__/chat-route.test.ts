import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SITE_DAILY_MODEL_TURNS_SIGNED_IN } from '@/lib/philip/config';

// ── Hoist stable mock refs so vi.mock factories can close over them ──────────
const { mockVerifyIdToken, mockFirestoreGet, mockChatCompletion, mockRateLimitEnforce } = vi.hoisted(() => ({
  mockVerifyIdToken: vi.fn(),
  mockFirestoreGet: vi.fn(),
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
  getAuth: vi.fn(() => ({ verifyIdToken: mockVerifyIdToken })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({ get: mockFirestoreGet })),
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
import { POST, buildPrompt, parseAgentResponse, fallbackRoute } from '@/app/api/chat/route';
import { resetPhilipRuntimeForTests } from '@/lib/philip/runtime';

const makeBody = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    message: 'hello',
    user: { role: 'client', name: 'Alice', email: 'alice@test.com' },
    idToken: '',
    ...overrides,
  });

const makeRequest = (body: string) =>
  new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });

const hfReply = (role: string) =>
  JSON.stringify({ reply: `You are a ${role}.`, action: null });

describe('POST /api/chat — resolveUserFromToken', () => {
  const ORIGINAL_HF_KEY = process.env.HUGGINGFACE_API_KEY;
  const ORIGINAL_MCP_URL = process.env.MCP_FIREBASE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    resetPhilipRuntimeForTests(); // red team: a cached catalogue must not leak between cases
    process.env.HUGGINGFACE_API_KEY = 'test-hf-key';
    process.env.MCP_FIREBASE_URL = ''; // disable MCP so no real network calls
    mockChatCompletion.mockResolvedValue({
      choices: [{ message: { content: hfReply('client') } }],
    });
  });

  afterEach(() => {
    process.env.HUGGINGFACE_API_KEY = ORIGINAL_HF_KEY;
    process.env.MCP_FIREBASE_URL = ORIGINAL_MCP_URL;
  });

  it('uses the Firestore role instead of the body role when idToken is valid', async () => {
    // body claims owner, but Firestore says client
    mockVerifyIdToken.mockResolvedValueOnce({ uid: 'user123' });
    mockFirestoreGet.mockResolvedValueOnce({
      data: () => ({ role: 'client', name: 'Alice', email: 'alice@test.com' }),
    });

    let capturedPrompt = '';
    mockChatCompletion.mockImplementationOnce(async (params: { messages: Array<{ role: string; content: string }> }) => {
      capturedPrompt = params.messages.find((m) => m.role === 'system')?.content ?? '';
      return { choices: [{ message: { content: hfReply('client') } }] };
    });

    const res = await POST(
      makeRequest(makeBody({ user: { role: 'owner', name: 'Attacker', email: 'x@x.com' }, idToken: 'valid-token' }))
    );

    expect(res.status).toBe(200);
    // System prompt should reflect the verified 'client' role, not the spoofed 'owner'
    expect(capturedPrompt).toContain('client');
    expect(capturedPrompt).not.toContain('Role: owner');
  });

  it('falls back to body.user when idToken is absent', async () => {
    let capturedPrompt = '';
    mockChatCompletion.mockImplementationOnce(async (params: { messages: Array<{ role: string; content: string }> }) => {
      capturedPrompt = params.messages.find((m) => m.role === 'system')?.content ?? '';
      return { choices: [{ message: { content: hfReply('client') } }] };
    });

    const res = await POST(
      makeRequest(makeBody({ user: { role: 'client', name: 'Bob', email: 'b@b.com' }, idToken: '' }))
    );

    expect(res.status).toBe(200);
    // verifyIdToken should NOT have been called
    expect(mockVerifyIdToken).not.toHaveBeenCalled();
    expect(capturedPrompt).toContain('Bob');
  });

  it('falls back to body.user when verifyIdToken rejects (expired / invalid token)', async () => {
    mockVerifyIdToken.mockRejectedValueOnce(new Error('Token expired'));

    let capturedPrompt = '';
    mockChatCompletion.mockImplementationOnce(async (params: { messages: Array<{ role: string; content: string }> }) => {
      capturedPrompt = params.messages.find((m) => m.role === 'system')?.content ?? '';
      return { choices: [{ message: { content: hfReply('client') } }] };
    });

    const res = await POST(
      makeRequest(makeBody({ user: { role: 'client', name: 'Carol', email: 'c@c.com' }, idToken: 'expired-token' }))
    );

    expect(res.status).toBe(200);
    // Route must not crash; it falls back gracefully to body.user
    expect(capturedPrompt).toContain('Carol');
  });

  it('returns 400 when message is absent', async () => {
    const res = await POST(
      makeRequest(JSON.stringify({ user: null, idToken: '' }))
    );
    expect(res.status).toBe(400);
  });

  it('returns a reply even when HuggingFace is unavailable (fallback router)', async () => {
    process.env.HUGGINGFACE_API_KEY = '';
    const res = await POST(makeRequest(makeBody({ message: 'show my balance' })));
    const json = await res.json() as { reply: string; action?: unknown };
    expect(res.status).toBe(200);
    expect(typeof json.reply).toBe('string');
  });

  it('marks the no-API-key keyword-router answer degraded: true, like the provider-failure path (QA #19)', async () => {
    process.env.HUGGINGFACE_API_KEY = '';
    const res = await POST(makeRequest(makeBody({ message: 'show my balance' })));
    const json = await res.json() as { reply: string; degraded?: boolean };
    expect(res.status).toBe(200);
    expect(json.degraded).toBe(true);
    // Control: the model was never asked, so this really was the keyword router answering.
    expect(mockChatCompletion).not.toHaveBeenCalled();
  });

  it('marks the response degraded: true when the HF/provider call itself fails (B2)', async () => {
    mockChatCompletion.mockRejectedValueOnce(new Error('ProviderApiError: depleted monthly credits'));
    const res = await POST(makeRequest(makeBody({ message: 'show my balance' })));
    const json = await res.json() as { reply: string; degraded?: boolean };
    expect(res.status).toBe(200);
    expect(json.degraded).toBe(true);
  });
});

describe('POST /api/chat — rate limiting (C25)', () => {
  const ORIGINAL_HF_KEY = process.env.HUGGINGFACE_API_KEY;
  const ORIGINAL_MCP_URL = process.env.MCP_FIREBASE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    resetPhilipRuntimeForTests(); // red team: a cached catalogue must not leak between cases
    process.env.HUGGINGFACE_API_KEY = 'test-hf-key';
    process.env.MCP_FIREBASE_URL = '';
    mockChatCompletion.mockResolvedValue({
      choices: [{ message: { content: hfReply('client') } }],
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

    const res = await POST(makeRequest(makeBody({ message: 'hello' })));

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ route: 'chat', limit: 20, windowSeconds: 60, identity: 'ip:127.0.0.1' })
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

    const res = await POST(makeRequest(makeBody({ message: 'hello' })));

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('30');
    expect(mockChatCompletion).not.toHaveBeenCalled();
  });

  it('enforces the daily cap: one shared counter for web and app, reset at midnight PHT, explained to the customer', async () => {
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock
      .mockResolvedValueOnce({ limited: false, count: 3, limit: 20, retryAfterSeconds: 40 })
      .mockResolvedValueOnce({ limited: true, count: 31, limit: 30, retryAfterSeconds: 7200 });

    const res = await POST(makeRequest(makeBody({ message: 'hello' })));

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({
        route: 'philip-daily',
        limit: 30,
        windowSeconds: 86_400,
        windowOffsetSeconds: 8 * 3600,
        identity: 'ip:127.0.0.1',
      })
    );
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('7200');
    const body = await res.json();
    expect(body.reply).toMatch(/today's 30 messages/);
    expect(body.reply).toMatch(/resets at midnight \(Philippine time\)/);
    expect(mockChatCompletion).not.toHaveBeenCalled();
  });

  it('past the site-wide daily ceiling the customer still gets an answer, in basic mode, with no model call', async () => {
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockClear();
    checkRateLimitMock
      .mockResolvedValueOnce({ limited: false, count: 3, limit: 20, retryAfterSeconds: 40 })
      .mockResolvedValueOnce({ limited: false, count: 4, limit: 30, retryAfterSeconds: 7200 })
      .mockResolvedValueOnce({ limited: true, count: 16, limit: 15, retryAfterSeconds: 7200 });

    const res = await POST(makeRequest(makeBody({ message: 'hello' })));

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ route: 'philip-site-daily', identity: 'guests', limit: 15, windowSeconds: 86_400, windowOffsetSeconds: 8 * 3600 })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.degraded).toBe(true);
    expect(typeof body.reply).toBe('string');
    expect(mockChatCompletion).not.toHaveBeenCalled();
  });

  it('counts a signed-in customer against the customers pool, which guests cannot empty', async () => {
    mockRateLimitEnforce.value = true;
    mockVerifyIdToken.mockResolvedValueOnce({ uid: 'user123' });
    mockFirestoreGet.mockResolvedValueOnce({ data: () => ({ role: 'client', name: 'Alice', email: 'alice@test.com' }) });
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockClear();

    await POST(makeRequest(makeBody({ message: 'hello', idToken: 'valid-token' })));

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ route: 'philip-site-daily', identity: 'customers', limit: SITE_DAILY_MODEL_TURNS_SIGNED_IN })
    );
    expect(checkRateLimitMock).not.toHaveBeenCalledWith(expect.objectContaining({ route: 'philip-site-daily', identity: 'guests' }));
  });

  it('does not count a caller who is already over their own limit against the site-wide ceiling', async () => {
    mockRateLimitEnforce.value = true;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockClear();
    checkRateLimitMock.mockResolvedValueOnce({ limited: true, count: 21, limit: 20, retryAfterSeconds: 30 });

    const res = await POST(makeRequest(makeBody({ message: 'hello' })));

    expect(res.status).toBe(429);
    expect(checkRateLimitMock).not.toHaveBeenCalledWith(expect.objectContaining({ route: 'philip-site-daily' }));
  });

  it('does not enforce (200) when the caller is over limit but enforcement is off, even with a real reply', async () => {
    mockRateLimitEnforce.value = false;
    const rateLimitModule = await import('@/lib/rateLimit');
    const checkRateLimitMock = vi.mocked(rateLimitModule.checkRateLimit);
    checkRateLimitMock.mockResolvedValueOnce({
      limited: true,
      count: 21,
      limit: 20,
      retryAfterSeconds: 30,
    });

    const res = await POST(makeRequest(makeBody({ message: 'hello' })));

    expect(res.status).toBe(200);
    expect(mockChatCompletion).toHaveBeenCalled();
  });

  it('still checks and enforces the rate limit even when HUGGINGFACE_API_KEY is unset (ordering fix)', async () => {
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

    const res = await POST(makeRequest(makeBody({ message: 'hello' })));

    expect(checkRateLimitMock).toHaveBeenCalled();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('45');
  });
});

describe('buildPrompt — document guardrail', () => {
  it('instructs Philip not to fabricate policies', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Do not fabricate prices, availability, or policies');
  });

  // DELIBERATE CHANGE (Philip Grounded Core Plan, Phase 1). The old rule "If that section is absent or
  // does not cover the question, escalate to the relevant staff" turned every knowledge-gate miss into a
  // staff ticket ("what is philstar all about" -> "send this to a broker?"). Philip now answers from the
  // Facts, or says he does not have it and OFFERS in words to pass it on (Bench decision 1).
  it('grounds requirement answers in the knowledge base and offers to pass on what it does not cover', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Only photocopies of documents can be provided');
    expect(prompt).toContain('ONLY from the "Company knowledge base" section');
    expect(prompt).toContain('offer to pass the question to the relevant staff');
    expect(prompt).not.toContain('escalate to the relevant staff');
    expect(prompt).not.toContain('If that section is absent');
  });

  it('names the company and forbids escalating a question it can answer (new pins)', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Philstar Marketing & Development Inc.');
    expect(prompt).toContain('Never attach escalate_inquiry to a question you can answer');
    expect(prompt).not.toContain('premium real estate company');
    expect(prompt).not.toContain('cannot answer / requires human judgment');
  });
});

describe('buildPrompt — quotation guidance (Gap Register: SS9.5 scope alignment)', () => {
  it('tells Philip it can answer quotation questions and never invent figures', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('quotations');
    expect(prompt).toContain('never invent figures');
  });

  it('tells Philip to direct accept/decline to the Balance page rather than act on it', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('do not attempt to accept/decline it yourself');
  });
});

describe('buildPrompt — multi-action reply phrasing (Gap Register Q11)', () => {
  it('instructs Philip not to let a completed phrase for one action bleed into a still-pending one', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('phrase each part according to that specific action');
    expect(prompt).toContain('show_property + schedule_appointment');
  });

  it('includes a second, structurally different multi-action example so the phrasing rule generalizes beyond one memorized case (Gap Register Q12 symptom 1)', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('browse properties in Quezon City and cancel my upcoming appointment');
    expect(prompt).toContain('"filter_properties"');
    expect(prompt).toContain('"cancel_appointment"');
  });
});

describe('buildPrompt — reschedule disambiguation rule (Gap Register Q8 sub-issue 1)', () => {
  it('tells Philip not to ask which appointment when only one non-cancelled candidate exists', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Only ask "which appointment" before rescheduling');
    expect(prompt).toContain('more than one non-Cancelled appointment');
  });

  it('forbids combining a disambiguation question with the Confirm/Cancel gate in the same reply', () => {
    const prompt = buildPrompt({ role: 'client', name: 'Alice', email: 'alice@test.com' });
    expect(prompt).toContain('Never combine a "which appointment" question with the Confirm/Cancel gate');
  });
});

describe('parseAgentResponse — autoSubmit confirmation override (C13)', () => {
  it('forces requiresConfirmation: true for schedule_appointment with autoSubmit, even when the model explicitly said false', () => {
    const raw = JSON.stringify({
      reply: 'Got it - opening the appointment form now.',
      action: {
        type: 'client',
        name: 'schedule_appointment',
        payload: { date: '2026-07-11', time: '14:00', type: 'Residential Consultation', autoSubmit: true },
        requiresConfirmation: false,
      },
    });
    const result = parseAgentResponse(raw);
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.requiresConfirmation).toBe(true);
    }
  });

  it('does not force confirmation for schedule_appointment without autoSubmit', () => {
    const raw = JSON.stringify({
      reply: 'Opening the appointment form.',
      action: {
        type: 'client',
        name: 'schedule_appointment',
        payload: { date: '2026-07-11' },
        requiresConfirmation: false,
      },
    });
    const result = parseAgentResponse(raw);
    if (result.action?.type === 'client') {
      expect(result.action.requiresConfirmation).toBe(false);
    }
  });
});

describe('fallbackRoute — greeting word-boundary fix (B3)', () => {
  it('does not treat "bullshit" as a greeting due to the substring "hi"', () => {
    const result = fallbackRoute('this is bullshit, nothing works');
    expect(result.reply).not.toContain("Hello! I'm Philip");
  });

  it('still greets on an actual greeting', () => {
    const result = fallbackRoute('hi there');
    expect(result.reply).toContain("Hello! I'm Philip");
  });

  it('still greets on "hello"', () => {
    const result = fallbackRoute('hello');
    expect(result.reply).toContain("Hello! I'm Philip");
  });
});

describe('parseAgentResponse — escalate_inquiry confirmation override', () => {
  it('forces requiresConfirmation: true even when the model explicitly said false', () => {
    const raw = JSON.stringify({
      reply: "I'll send this to our accounting team.",
      action: {
        type: 'client',
        name: 'escalate_inquiry',
        payload: { message: 'Customer disputes a charge.', department: 'accountant' },
        requiresConfirmation: false,
      },
    });
    const result = parseAgentResponse(raw);
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.requiresConfirmation).toBe(true);
    }
  });
});

describe('fallbackRoute — escalate_inquiry (Gap Register: AI escalation routing)', () => {
  it('routes an explicit human-escalation request to escalate_inquiry', () => {
    const result = fallbackRoute('can I talk to a real person about my balance');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('escalate_inquiry');
      expect(result.action.requiresConfirmation).toBe(true);
      expect((result.action.payload as { department?: string })?.department).toBe('accountant');
    }
  });

  it('classifies a broker-style property request as department: broker by default', () => {
    const result = fallbackRoute('connect me with a broker about a commercial unit');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect((result.action.payload as { department?: string })?.department).toBe('broker');
    }
  });

  it('classifies a venues/events request as department: marketing', () => {
    const result = fallbackRoute('speak with marketing about booking a venue for an event');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect((result.action.payload as { department?: string })?.department).toBe('marketing');
    }
  });
});

describe('parseAgentResponse — reschedule_appointment confirmation override (roadmap #6)', () => {
  it('forces requiresConfirmation: true even when the model explicitly said false', () => {
    const raw = JSON.stringify({
      reply: 'I can move your appointment.',
      action: {
        type: 'client',
        name: 'reschedule_appointment',
        payload: { newDate: '2026-07-20', newTime: '15:00' },
        requiresConfirmation: false,
      },
    });
    const result = parseAgentResponse(raw);
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.requiresConfirmation).toBe(true);
    }
  });
});

describe('parseAgentResponse — actions[] parity (roadmap #7)', () => {
  it('parses a plural actions array and mirrors the first entry in action', () => {
    const raw = JSON.stringify({
      reply: 'Sure.',
      actions: [
        { type: 'navigate', target: 'balance' },
        { type: 'client', name: 'show_balance' },
      ],
    });
    const result = parseAgentResponse(raw);
    expect(result.actions).toHaveLength(2);
    expect(result.action?.type).toBe('navigate');
    expect(result.actions?.[1]).toMatchObject({ type: 'client', name: 'show_balance' });
  });

  it('falls back to wrapping the singular action field into actions', () => {
    const raw = JSON.stringify({
      reply: 'Sure.',
      action: { type: 'client', name: 'show_balance' },
    });
    const result = parseAgentResponse(raw);
    expect(result.actions).toHaveLength(1);
    expect(result.actions?.[0]).toMatchObject({ type: 'client', name: 'show_balance' });
  });

  it('drops invalid entries from the actions array instead of failing the whole response', () => {
    const raw = JSON.stringify({
      reply: 'Sure.',
      actions: [
        { type: 'client', name: 'not_a_real_action' },
        { type: 'client', name: 'show_balance' },
      ],
    });
    const result = parseAgentResponse(raw);
    expect(result.actions).toHaveLength(1);
    expect(result.action).toMatchObject({ type: 'client', name: 'show_balance' });
  });
});

describe('parseAgentResponse — malformed/truncated JSON safety (Q12)', () => {
  it('recovers a valid JSON object even with stray leading/trailing text around it', () => {
    const raw = `Sure, here you go:\n${JSON.stringify({
      reply: 'Here are the details.',
      action: { type: 'client', name: 'show_balance' },
    })}\nLet me know if you need anything else!`;
    const result = parseAgentResponse(raw);
    expect(result.reply).toBe('Here are the details.');
    expect(result.action).toMatchObject({ type: 'client', name: 'show_balance' });
  });

  it('does not leak raw truncated JSON as the reply when generation is cut off mid-object', () => {
    // Simulates a max_tokens cutoff mid-way through a second action's payload —
    // no top-level '}' ever appears, so this never was recoverable JSON.
    const raw = '{"reply":"Here are Villa Hasen\'s details. Shall I book a viewing for August 15?","actions":[{"type":"client","name":"show_property","payload":{"query":"Villa Hasen"},"description":"open property details"},{"type":"client","name":"schedule_appointment","payload":{"date":"2026-08-15"';
    const result = parseAgentResponse(raw);
    expect(result.reply).not.toContain('{');
    expect(result.reply).not.toContain('"actions"');
    expect(result.action).toBeUndefined();
    expect(result.actions).toBeUndefined();
  });

  it('does not leak raw JSON as the reply when the whole response is unparseable garbage', () => {
    const raw = '{"reply": "unterminated string value';
    const result = parseAgentResponse(raw);
    expect(result.reply).not.toContain('{');
    expect(result.action).toBeUndefined();
  });
});

describe('fallbackRoute — reschedule routing (roadmap #6)', () => {
  it('routes a reschedule request to reschedule_appointment, not schedule_appointment', () => {
    const result = fallbackRoute('I want to reschedule my appointment to 2026-07-20 at 3pm');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('reschedule_appointment');
      expect(result.action.requiresConfirmation).toBe(true);
      expect((result.action.payload as { newDate?: string })?.newDate).toBe('2026-07-20');
    }
  });

  it('still schedules a fresh appointment when "reschedule" is not mentioned', () => {
    const result = fallbackRoute('schedule an appointment tomorrow at 2pm');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('schedule_appointment');
    }
  });
});

describe('fallbackRoute — compound request caveat (Gap Register Q10)', () => {
  it('flags that the property-viewing half of a compound request was not handled', () => {
    const result = fallbackRoute('show me Villa Hasen and schedule a viewing appointment for it tomorrow at 2pm');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('schedule_appointment');
    }
    expect(result.reply).toContain('one request at a time');
  });

  it('does not add the caveat for a plain scheduling request', () => {
    const result = fallbackRoute('schedule a viewing appointment for a property in Quezon City');
    expect(result.reply).toBeUndefined();
  });
});

describe('fallbackRoute — faqs navigation (Gap Register: SS4.3/SS7.6 system-usage help)', () => {
  it('routes a "how do I use this app" question to the faqs nav target', () => {
    const result = fallbackRoute('how do I use this app');
    expect(result.action).toMatchObject({ type: 'navigate', target: 'faqs' });
  });

  it('routes an explicit FAQ mention to the faqs nav target', () => {
    const result = fallbackRoute('do you have a frequently asked questions page');
    expect(result.action).toMatchObject({ type: 'navigate', target: 'faqs' });
  });
});

describe('fallbackRoute — company keyword fix (B3)', () => {
  it('matches "what is your address"', () => {
    const result = fallbackRoute('what is your address');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('show_company_details');
    }
  });

  it('matches "what is your phone number"', () => {
    const result = fallbackRoute('what is your phone number');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('show_company_details');
    }
  });
});
