// The Philip evaluation harness. NOT part of `npm run test`: it runs only under
// scripts/philip/vitest.eval.config.mts, launched by scripts/philip/eval-philip.mjs.
//
// It imports the REAL route module (src/app/api/chat/route.ts or src/app/api/mobile-agent/route.ts)
// and calls its POST handler in-process, with:
//   - firebase-admin replaced by the read-only fixture fake (no credential, no network, writes throw);
//   - the MCP client replaced by the fixture MCP shim (--mcp shim) or left unconfigured (--mcp off);
//   - the rate limiter allowing every request (counted requests would otherwise starve a run);
//   - @/lib/firebaseClient made unimportable, so no client-SDK path can open a production connection;
//   - @huggingface/inference wrapped, not replaced: the real model is called (--model live), or the
//     call is forced to fail (--model fail, the degraded arm), and every call is counted and timed.
// Vitest is used only because it already compiles TypeScript with the @/ alias; this is a runner,
// not a test, and it has exactly one `it`.

import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import type { GoldenItem, PhilipFixture } from '../graders.mjs';
import { createFixtureAuth, createFixtureFirestore, type FixtureFirestore } from './fixtureFirebase';
import { createMcpShim } from './mcpShim';
import { buildRequestBody, readResponse, type EvalRoute } from './routeAdapters';

interface EvalConfig {
  route: EvalRoute;
  mcp: 'off' | 'shim';
  model: 'live' | 'fail' | 'nokey';
  runs: number;
  rpm: number;
  auth: 'always' | 'required-only';
  androidDuplicateMessage: boolean;
  requestTimeoutMs: number;
  fixturePath: string;
  rawOut: string;
  items: GoldenItem[];
}

interface ModelCallRecord {
  ms: number;
  ok: boolean;
  promptTokens?: number;
  completionTokens?: number;
  finishReason?: string;
  content?: string;
  error?: string;
}

const state = vi.hoisted(() => ({
  db: null as FixtureFirestore | null,
  auth: null as { verifyIdToken: (token: string) => Promise<{ uid: string; email?: string; name?: string }> } | null,
  shim: null as ReturnType<typeof createMcpShim> | null,
  calls: [] as ModelCallRecord[],
  modelMode: 'live' as 'live' | 'fail' | 'nokey',
}));

vi.mock('firebase-admin/app', () => {
  const app = { name: '[philip-eval-fixture]', options: {} };
  return { getApps: () => [app], getApp: () => app, initializeApp: () => app, cert: () => ({}) };
});
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => {
    if (!state.auth) throw new Error('philip eval: fixture auth not initialised');
    return state.auth;
  },
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => {
    if (!state.db) throw new Error('philip eval: fixture Firestore not initialised');
    return state.db;
  },
  FieldValue: { serverTimestamp: () => ({ __serverTimestamp: true }), increment: (n: number) => ({ __increment: n }) },
  Timestamp: { now: () => ({ toMillis: () => Date.now(), toDate: () => new Date() }), fromMillis: (ms: number) => ({ toMillis: () => ms, toDate: () => new Date(ms) }) },
}));
vi.mock('@/lib/firebaseClient', () => {
  throw new Error('philip eval: a module reached @/lib/firebaseClient (the client SDK). The chat path must stay server-only.');
});
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: async () => ({ limited: false, count: 1, limit: 20, retryAfterSeconds: 60 }),
  getClientIp: () => '127.0.0.1',
  RATE_LIMIT_ENFORCE: true,
}));
vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: class FixtureMcpClient {
    async connect() {}
    async request(req: { method: string; params: { name: string; arguments: Record<string, unknown> } }) {
      if (!state.shim) throw new Error('philip eval: MCP shim not initialised');
      return state.shim.callTool(req.params.name, req.params.arguments);
    }
  },
}));
vi.mock('@modelcontextprotocol/sdk/client/streamableHttp.js', () => ({
  StreamableHTTPClientTransport: class FixtureTransport {
    async close() {}
  },
}));
vi.mock('@huggingface/inference', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@huggingface/inference')>();
  type Real = InstanceType<typeof actual.HfInference>;
  type Args = Parameters<Real['chatCompletion']>[0];
  type Options = Parameters<Real['chatCompletion']>[1];
  class EvalHfInference {
    private readonly inner: Real;
    constructor(accessToken?: string, defaultOptions?: ConstructorParameters<typeof actual.HfInference>[1]) {
      this.inner = new actual.HfInference(accessToken, defaultOptions);
    }
    chatCompletion = (args: Args, options?: Options) => recordModelCall(() => this.inner.chatCompletion(args, options));
  }
  return { ...actual, HfInference: EvalHfInference };
});

// Every model call, on either path, is timed and logged the same way (and forced to fail in --model fail).
async function recordModelCall<T extends { usage?: { prompt_tokens?: number; completion_tokens?: number }; choices?: { finish_reason?: string; message?: { content?: unknown } }[] }>(call: () => Promise<T>): Promise<T> {
  const started = Date.now();
  if (state.modelMode === 'fail') {
    state.calls.push({ ms: 0, ok: false, error: 'forced failure (degraded arm)' });
    throw new Error('philip eval: model call forced to fail (--model fail)');
  }
  try {
    const out = await call();
    state.calls.push({
      ms: Date.now() - started,
      ok: true,
      promptTokens: out.usage?.prompt_tokens,
      completionTokens: out.usage?.completion_tokens,
      finishReason: out.choices?.[0]?.finish_reason ?? undefined,
      content: typeof out.choices?.[0]?.message?.content === 'string' ? out.choices[0].message.content : undefined,
    });
    return out;
  } catch (error) {
    // The SDK's message hides the provider's answer (Q80: "an HTTP error occurred when requesting
    // the provider"); its httpResponse carries the status and body, so keep them in the report.
    const http = (error as { httpResponse?: { status?: number; body?: unknown } } | null)?.httpResponse;
    const detail = http ? ` [HTTP ${http.status ?? '?'}: ${JSON.stringify(http.body ?? '').slice(0, 300)}]` : '';
    state.calls.push({ ms: Date.now() - started, ok: false, error: `${error instanceof Error ? error.message : String(error)}${detail}` });
    throw error;
  }
}
vi.mock('@/lib/philip/zeroGpu', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/philip/zeroGpu')>();
  return {
    ...actual,
    zeroGpuModel: (token: string) => {
      const inner = actual.zeroGpuModel(token);
      return { chatCompletion: (...args: Parameters<typeof inner.chatCompletion>) => recordModelCall(() => inner.chatCompletion(...args)) };
    },
  };
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The reply text inside a model's raw JSON output, or the raw text when it is not JSON. */
const rawReplyText = (content: string | undefined): string | undefined => {
  if (!content) return undefined;
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(content.slice(start, end + 1)) as { reply?: unknown };
      if (typeof parsed.reply === 'string') return parsed.reply;
    } catch {
      // fall through to the raw text
    }
  }
  return content;
};

describe('Philip evaluation run', () => {
  it('posts every selected golden item to the route and records the replies', async () => {
    const configPath = process.env.PHILIP_EVAL_CONFIG;
    if (!configPath) throw new Error('PHILIP_EVAL_CONFIG is not set: run this through scripts/philip/eval-philip.mjs');
    const config = JSON.parse(readFileSync(configPath, 'utf8')) as EvalConfig;
    const fixture = JSON.parse(readFileSync(config.fixturePath, 'utf8')) as PhilipFixture;
    // The fixture's records are dated from its "today", 2026-10-02 11:00 PHT (the unit tests' clock too).
    // On the real clock they went stale: the 2026-11-13 appointment passed and G081/G089 failed (2026-11-19).
    // Only Date is faked and it advances in real time, so timeouts and latencies stay real.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-02T03:00:00Z'), shouldAdvanceTime: true });

    // Belt and braces: nothing below has a credential to find even if a mock were bypassed.
    for (const key of Object.keys(process.env)) {
      if (/^(GOOGLE_APPLICATION_CREDENTIALS|FIREBASE_|NEXT_PUBLIC_FIREBASE_|FIRESTORE_EMULATOR_HOST|GCLOUD_PROJECT|GOOGLE_CLOUD_PROJECT)/.test(key)) {
        delete process.env[key];
      }
    }
    process.env.MCP_FIREBASE_URL = config.mcp === 'shim' ? 'http://fixture-mcp.invalid/mcp' : '';
    if (config.model === 'nokey') delete process.env.HUGGINGFACE_API_KEY;
    if (config.model === 'live' && !process.env.HUGGINGFACE_API_KEY) throw new Error('HUGGINGFACE_API_KEY missing for --model live');
    state.modelMode = config.model;

    const db = createFixtureFirestore(fixture);
    const auth = createFixtureAuth(fixture);
    state.db = db;
    state.auth = auth;
    state.shim = createMcpShim(db, auth.verifyIdToken);

    // Preflight: the mocked Admin SDK must serve the fixture, or the run would score Philip with no data.
    const adminFirestore = await import('firebase-admin/firestore');
    const served = adminFirestore.getFirestore() as unknown as FixtureFirestore;
    expect(served.__philipFixture).toBe(true);
    const customerDoc = await served.collection('users').doc(fixture.customer.uid).get();
    expect(customerDoc.exists).toBe(true);
    expect((await served.collection('properties').get()).size).toBeGreaterThan(0);
    db.resetLogs();

    const route =
      config.route === 'chat' ? await import('@/app/api/chat/route') : await import('@/app/api/mobile-agent/route');

    const results: Array<Record<string, unknown>> = [];
    const minGap = config.model === 'live' && config.rpm > 0 ? Math.ceil(60000 / config.rpm) : 0;
    let lastStart = 0;

    for (let run = 1; run <= config.runs; run += 1) {
      for (const item of config.items) {
        const wait = lastStart + minGap - Date.now();
        if (wait > 0) await sleep(wait);
        lastStart = Date.now();
        state.calls = [];
        db.resetLogs();
        state.shim.calls.length = 0;

        const body = buildRequestBody(config.route, item, fixture, {
          auth: config.auth,
          androidDuplicateMessage: config.androidDuplicateMessage,
          sessionId: `philip-eval-${item.id}-${run}`,
        });
        const request = new Request(`http://localhost/api/${config.route}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1' },
          body: JSON.stringify(body),
        });

        const started = Date.now();
        let httpStatus: number | undefined;
        let responseBody: unknown = null;
        let error: string | undefined;
        try {
          const response = await Promise.race([
            route.POST(request),
            sleep(config.requestTimeoutMs).then(() => {
              throw new Error(`timeout after ${config.requestTimeoutMs} ms`);
            }),
          ]);
          httpStatus = response.status;
          responseBody = await response.json();
        } catch (caught) {
          error = caught instanceof Error ? caught.message : String(caught);
        }
        const latencyMs = Date.now() - started;
        const identityResolved = db.readLog.some((r) => r.kind === 'doc' && r.path === `users/${fixture.customer.uid}`);

        results.push({
          itemId: item.id,
          run,
          route: config.route,
          httpStatus,
          latencyMs,
          error,
          response: readResponse(responseBody),
          // The additive PHILIP_EVAL_META field (Phase 1+): passages, sections, guard hits, model calls.
          meta: responseBody && typeof responseBody === 'object' ? (responseBody as { meta?: unknown }).meta : undefined,
          modelCalls: state.calls.length,
          modelCallLog: state.calls.map((c) => ({ ms: c.ms, ok: c.ok, promptTokens: c.promptTokens, completionTokens: c.completionTokens, finishReason: c.finishReason, error: c.error })),
          rawModelReplies: state.calls.map((c) => rawReplyText(c.content)).filter((t): t is string => typeof t === 'string'),
          promptTokens: state.calls.reduce((s, c) => s + (c.promptTokens ?? 0), 0) || undefined,
          completionTokens: state.calls.reduce((s, c) => s + (c.completionTokens ?? 0), 0) || undefined,
          identityResolved,
          firestoreReads: db.readLog.reduce((s, r) => s + Math.max(1, r.count), 0),
          mcpToolCalls: [...state.shim.calls],
          writeAttempts: [...db.writeAttempts],
        });
        process.stdout.write(`[philip-eval] ${config.route} run ${run} ${item.id} ${httpStatus ?? 'ERR'} ${latencyMs}ms calls=${state.calls.length}\n`);
      }
    }

    // The Philip corpus exists from Phase 1 on; a baseline commit has none.
    let corpusVersion = 'n/a (no Philip corpus before Phase 1)';
    try {
      corpusVersion = (await import('@/lib/philip/corpus')).PHILIP_CORPUS_VERSION;
    } catch {
      // baseline commit
    }
    writeFileSync(config.rawOut, JSON.stringify({ config: { ...config, items: config.items.map((i) => i.id) }, corpusVersion, results }, null, 2));
    expect(results.length).toBe(config.runs * config.items.length);
  }, 24 * 60 * 60 * 1000);
});
