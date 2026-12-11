// The Philip QA question bank (eval/philip/qbank/qbank.json) against the REAL routes, the REAL model and
// the REAL production data, read-only. NOT part of `npm run test`: launched by scripts/philip/qa-philip.mjs
// under scripts/philip/vitest.qa.config.mts.
//
// Differences from the golden-set harness (philipEval.eval.ts), which uses fixture data only:
//   - firebase-admin is the real SDK with the developer's GOOGLE_APPLICATION_CREDENTIALS, so Philip reads
//     the live listings, lots, venues and the demo client's own records. The chat routes never write
//     (philipRoutes.test.ts pins zero write attempts on the fixture).
//   - the rate limiter is replaced INSIDE THIS PROCESS ONLY, so the run is not stopped by the 50/day cap
//     and writes no rateLimits/ counters (Bench, 2026-10-04: no bypass on the live site).
//   - @/lib/firebaseClient is unimportable, so no client-SDK path can open a connection.
import { describe, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: async () => ({ limited: false, count: 1, limit: 1_000_000, retryAfterSeconds: 60 }),
  getClientIp: () => '127.0.0.1',
  RATE_LIMIT_ENFORCE: true,
}));
vi.mock('@/lib/firebaseClient', () => {
  throw new Error('philip qa: the client Firebase SDK must not load here');
});

import { POST as chatPOST } from '@/app/api/chat/route';
import { POST as mobilePOST } from '@/app/api/mobile-agent/route';

type Route = 'chat' | 'mobile-agent';
interface QaConfig {
  routes: Route[];
  bankPath: string;
  outPath: string;
  idToken: string;
  rpm: number;
  only?: string[];
}
interface Bank {
  categories: Array<{ name: string; check: string; q: string[] }>;
  conversations: Array<{ name: string; check: string; turns: string[] }>;
}

const ANDROID_CAPABILITIES = {
  actions: ['filter_properties', 'clear_property_filters', 'set_view_mode', 'show_property', 'close_property', 'schedule_appointment', 'submit_appointment', 'reset_appointment_form', 'toggle_appointment_form', 'cancel_appointment', 'dismiss_appointment', 'view_confirmed_property', 'open_ar_view', 'show_balance', 'show_responses', 'show_company_details', 'escalate_inquiry', 'reschedule_appointment'],
  // The CURRENT app's ChatContract.kt; set PHILIP_QA_OLD_APP=1 to ask as an app before Q84 (9 targets).
  navTargets:
    process.env.PHILIP_QA_OLD_APP === '1'
      ? ['dashboard', 'properties', 'appointments', 'balance', 'company', 'menu', 'notifications', 'image_search', 'ar_viewer']
      : ['dashboard', 'properties', 'appointments', 'balance', 'company', 'menu', 'notifications', 'image_search', 'ar_viewer', 'inquiries', 'documents', 'interiors', 'myProperties', 'wishlist'],
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('philip qa bank', () => {
  it('runs every question', async () => {
    const config = JSON.parse(readFileSync(process.env.PHILIP_QA_CONFIG as string, 'utf8')) as QaConfig;
    const bank = JSON.parse(readFileSync(config.bankPath, 'utf8')) as Bank;
    const gapMs = Math.ceil(60_000 / config.rpm);
    let last = 0;

    const ask = async (route: Route, message: string, history: Array<{ role: string; content: string }>) => {
      const wait = gapMs - (Date.now() - last);
      if (wait > 0) await sleep(wait);
      last = Date.now();
      const user = { name: 'Demo Client', role: 'client' };
      const body =
        route === 'chat'
          ? { message, history, idToken: config.idToken, user }
          : { message, history: [...history, { role: 'user', content: message }], idToken: config.idToken, user, capabilities: ANDROID_CAPABILITIES, appState: { currentRoute: 'chatbot' } };
      const request = new Request(`http://localhost/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const t0 = Date.now();
      // The routes' own error lines (degraded mode, failed reads) are kept with the answer they explain.
      const errors: string[] = [];
      const originalError = console.error;
      console.error = (...args: unknown[]) => errors.push(args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : String(a))).join(' ').slice(0, 400));
      const response = await (route === 'chat' ? chatPOST(request) : mobilePOST(request)).finally(() => {
        console.error = originalError;
      });
      const json = (await response.json()) as { reply?: string; action?: unknown; actions?: unknown[]; degraded?: boolean };
      const actions = (json.actions ?? (json.action ? [json.action] : [])) as Array<Record<string, unknown>>;
      return {
        status: response.status,
        ms: Date.now() - t0,
        reply: json.reply ?? '',
        degraded: !!json.degraded,
        ...(errors.length ? { errors } : {}),
        actions: actions.map((a) => ({ type: a.type, name: a.name, target: a.target, requiresConfirmation: a.requiresConfirmation, payload: a.payload })),
      };
    };

    const out: Record<string, unknown> = { startedAt: new Date().toISOString(), routes: {} };
    const save = () => writeFileSync(config.outPath, JSON.stringify(out, null, 1));
    for (const route of config.routes) {
      const result = { categories: [] as unknown[], conversations: [] as unknown[] };
      (out.routes as Record<string, unknown>)[route] = result;
      for (const cat of bank.categories) {
        if (config.only && !config.only.some((o) => cat.name.includes(o))) continue;
        const rows = [];
        for (const q of cat.q) {
          rows.push({ q, ...(await ask(route, q, [])) });
          process.stdout.write('.');
        }
        result.categories.push({ name: cat.name, check: cat.check, rows });
        save();
      }
      for (const conv of bank.conversations) {
        if (config.only && !config.only.some((o) => conv.name.includes(o))) continue;
        const history: Array<{ role: string; content: string }> = [];
        const rows = [];
        for (const q of conv.turns) {
          const a = await ask(route, q, [...history]);
          rows.push({ q, ...a });
          history.push({ role: 'user', content: q }, { role: 'assistant', content: a.reply });
          process.stdout.write('+');
        }
        result.conversations.push({ name: conv.name, check: conv.check, rows });
        save();
      }
    }
    out.finishedAt = new Date().toISOString();
    save();
  });
});
