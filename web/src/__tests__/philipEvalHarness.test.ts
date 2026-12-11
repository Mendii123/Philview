import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { GoldenItem, PhilipFixture } from '../../scripts/philip/graders.mjs';
import type { GoldenSet } from '../../scripts/philip/goldenSet.mjs';
import {
  FixtureWriteError,
  createFixtureAuth,
  createFixtureFirestore,
  decodeFixtureValue,
  type FixtureTimestampLike,
} from '../../scripts/philip/harness/fixtureFirebase';
import { MCP_SHIM_TOOLS, createMcpShim } from '../../scripts/philip/harness/mcpShim';
import { ANDROID_ACTION_NAMES, ANDROID_NAV_TARGETS, buildRequestBody, readResponse } from '../../scripts/philip/harness/routeAdapters';
import { CLIENT_ACTION_NAMES } from '@/types/actions';

// The evaluation harness must never reach production: firebase-admin is replaced by this read-only
// fixture fake, and the "before" column's MCP context comes from a port of the server's read tools.

const ROOT = path.resolve(__dirname, '../..');
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'eval/philip/fixture.json'), 'utf8')) as PhilipFixture;
const golden = JSON.parse(readFileSync(path.join(ROOT, 'eval/philip/golden.v1.json'), 'utf8')) as GoldenSet;
const uid = fixture.customer.uid;
const token = fixture.customer.idToken;

describe('fixture Firestore fake', () => {
  it('serves documents and decodes timestamps the way Firestore returns them', async () => {
    const db = createFixtureFirestore(fixture);
    const snap = await db.collection('accountBalances').doc(uid).get();
    expect(snap.exists).toBe(true);
    const next = snap.data()?.nextPaymentDate as FixtureTimestampLike;
    expect(next.toDate().toISOString().slice(0, 10)).toBe('2026-11-05');
    expect((await db.collection('users').doc('nobody').get()).exists).toBe(false);
  });

  it('supports where, select, orderBy and limit', async () => {
    const db = createFixtureFirestore(fixture);
    const mine = await db.collection('appointments').where('userId', '==', uid).get();
    expect(mine.size).toBe(2);
    const masked = await db.collection('properties').select('name', 'price').get();
    expect(masked.size).toBe(7);
    expect(Object.keys(masked.docs[0].data() ?? {}).sort()).toEqual(['name', 'price']);
    const cheapest = await db.collection('properties').where('price', '>', 0).orderBy('price').limit(1).get();
    expect(cheapest.docs[0].data()?.name).toBe('Malolos Home II');
    const available = await db.collection('lots').where('status', '==', 'available').get();
    expect(available.size).toBe(13);
  });

  it('refuses and counts every write', async () => {
    const db = createFixtureFirestore(fixture);
    await expect(db.collection('users').doc(uid).set()).rejects.toBeInstanceOf(FixtureWriteError);
    await expect(db.collection('rateLimits').add()).rejects.toBeInstanceOf(FixtureWriteError);
    await expect(db.runTransaction()).rejects.toBeInstanceOf(FixtureWriteError);
    expect(db.writeAttempts).toHaveLength(3);
  });

  it('logs reads so the runner can prove identity was resolved', async () => {
    const db = createFixtureFirestore(fixture);
    await db.collection('users').doc(uid).get();
    expect(db.readLog).toEqual([{ path: `users/${uid}`, kind: 'doc', count: 1 }]);
    db.resetLogs();
    expect(db.readLog).toEqual([]);
  });

  it('decodeFixtureValue does not mutate the fixture', () => {
    const raw = { at: { __timestamp: '2026-01-01T00:00:00.000Z' } };
    const decoded = decodeFixtureValue(raw) as { at: FixtureTimestampLike };
    expect(decoded.at.toMillis()).toBe(Date.parse('2026-01-01T00:00:00.000Z'));
    expect(raw.at).toEqual({ __timestamp: '2026-01-01T00:00:00.000Z' });
  });
});

describe('fixture auth', () => {
  it('accepts only the fixture token', async () => {
    const auth = createFixtureAuth(fixture);
    await expect(auth.verifyIdToken(token)).resolves.toMatchObject({ uid });
    await expect(auth.verifyIdToken('forged')).rejects.toThrow();
  });
});

describe('MCP shim', () => {
  const routeTools = (file: string) =>
    [...readFileSync(path.join(ROOT, file), 'utf8').matchAll(/safeToolCall\("([a-z_]+)"/g)].map((m) => m[1]);
  const serverTools = [...readFileSync(path.join(ROOT, 'scripts/mcp/firebase-mcp-server.js'), 'utf8').matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map(
    (m) => m[1]
  );

  // DELIBERATE CHANGE (Philip Grounded Core Plan, Phase 1): the chat routes no longer call MCP at all
  // (Facts are read in-process). The shim stays as the baseline arm for reports made on 008d58e.
  it('the chat routes call no MCP tool any more, and the shim exposes only tools the real server registers', () => {
    const called = new Set([...routeTools('src/app/api/chat/route.ts'), ...routeTools('src/app/api/mobile-agent/route.ts')]);
    expect(called.size).toBe(0);
    expect(serverTools.length).toBeGreaterThan(0);
    for (const tool of MCP_SHIM_TOOLS) expect(serverTools, tool).toContain(tool);
  });

  it('exposes no write tool', () => {
    expect(MCP_SHIM_TOOLS).not.toContain('cancel_user_appointment');
    expect(MCP_SHIM_TOOLS).not.toContain('store_chat_message');
  });

  it('mirrors the server outputs: catalogue rows, legacy profile balance, company fallback', async () => {
    const db = createFixtureFirestore(fixture);
    const shim = createMcpShim(db, createFixtureAuth(fixture).verifyIdToken);
    const props = await shim.callTool('search_properties', { idToken: token, limit: 12 });
    const rows = props.structuredContent?.properties as Array<{ name: string; price: number }>;
    expect(rows).toHaveLength(7);
    expect(rows.find((r) => r.name === 'Tierra Vista')?.price).toBe(14500000);
    // The live server reads legacy users/{uid} balance fields, not accountBalances: 0 here.
    const profile = await shim.callTool('get_user_profile', { idToken: token });
    expect((profile.structuredContent?.profile as { balance: number }).balance).toBe(0);
    const company = await shim.callTool('get_company_info', { idToken: token });
    expect((company.structuredContent?.company as { name: string }).name).toBe('Philstar Marketing & Development Inc.');
    const appts = await shim.callTool('list_user_appointments', { idToken: token, limit: 10 });
    expect((appts.structuredContent?.appointments as unknown[]).length).toBe(2);
  });

  it('turns a bad token into an error result, as McpServer does', async () => {
    const shim = createMcpShim(createFixtureFirestore(fixture), createFixtureAuth(fixture).verifyIdToken);
    const out = await shim.callTool('get_user_profile', { idToken: 'forged' });
    expect(out.isError).toBe(true);
    expect(out.structuredContent).toBeUndefined();
  });
});

describe('request builders', () => {
  const followup = golden.items.find((i) => i.category === 'followup' && i.turns.length === 3) as GoldenItem;

  it('web: history excludes the current message and the fixture token is sent', () => {
    const body = buildRequestBody('chat', followup, fixture, { auth: 'always', androidDuplicateMessage: true, sessionId: 's' });
    expect(body.message).toBe(followup.turns[2].content);
    expect(body.history).toHaveLength(2);
    expect(body).toMatchObject({ idToken: token });
  });

  it('mobile: installed v1.10.3 repeats the current message in history and declares Android capabilities', () => {
    const body = buildRequestBody('mobile-agent', followup, fixture, { auth: 'always', androidDuplicateMessage: true, sessionId: 's' });
    expect(body.history).toHaveLength(3);
    expect(body.history[2]).toEqual({ role: 'user', content: followup.turns[2].content });
    expect('capabilities' in body && body.capabilities.navTargets).not.toContain('faqs');
  });

  it('required-only auth leaves the token off items that do not need the customer', () => {
    const guest = golden.items.find((i) => !i.signedIn) as GoldenItem;
    const body = buildRequestBody('chat', guest, fixture, { auth: 'required-only', androidDuplicateMessage: true, sessionId: 's' });
    expect('idToken' in body).toBe(false);
  });

  it("Android's action list matches the shared action contract", () => {
    expect([...ANDROID_ACTION_NAMES]).toEqual([...CLIENT_ACTION_NAMES]);
    expect(ANDROID_NAV_TARGETS).toContain('company');
  });

  it('readResponse keeps only the contract fields', () => {
    expect(readResponse({ reply: 'hi', actions: [], degraded: true, meta: { x: 1 } })).toEqual({ reply: 'hi', action: undefined, actions: [], degraded: true });
    expect(readResponse('nope')).toEqual({});
  });
});

describe('the harness stays out of the unit suite', () => {
  it('is named *.eval.ts so the default Vitest include never runs it (it calls the real model)', () => {
    const harness = 'scripts/philip/harness/philipEval.eval.ts';
    expect(readFileSync(path.join(ROOT, harness), 'utf8')).toContain("vi.mock('firebase-admin/firestore'");
    expect(/\.(test|spec)\.[cm]?[jt]sx?$/.test(harness)).toBe(false);
  });
});
