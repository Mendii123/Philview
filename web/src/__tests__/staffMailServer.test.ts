import { describe, it, expect, beforeEach } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import type { EmailRoutingConfig } from '@/lib/cloudflareEmailRouting';
import {
  activatePendingForwards,
  provisionStaffMailForward,
  readStaffMailForwardStatuses,
  removeStaffMailForward,
  resendStaffMailConfirmation,
  setStaffMailForwardEnabled,
  StaffMailInputError,
} from '@/lib/staffMailServer';

/** An in-memory Cloudflare: destinations on the account, rules on the zone. */
function fakeCloudflare() {
  const cf = {
    destinations: [] as Array<{ id: string; email: string; verified: string | null }>,
    rules: new Map<string, { enabled: boolean; to: string; forward: string; name?: string }>(),
    log: [] as string[],
    nextId: 1,
  };
  const fetchImpl = async (url: string, init: RequestInit) => {
    const method = String(init.method);
    const path = url.replace('https://api.cloudflare.com/client/v4', '');
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    cf.log.push(`${method} ${path.split('?')[0]}`);
    const ok = (result: unknown) => new Response(JSON.stringify({ success: true, result }), { status: 200 });
    if (path.startsWith('/accounts/acct/email/routing/addresses')) {
      const id = decodeURIComponent(path.split('/addresses/')[1] ?? '');
      if (method === 'GET') return ok(cf.destinations);
      if (method === 'POST') {
        const d = { id: `dest-${cf.nextId++}`, email: body.email, verified: null };
        cf.destinations.push(d);
        return ok(d);
      }
      if (method === 'DELETE') {
        cf.destinations = cf.destinations.filter((d) => d.id !== id);
        return ok(null);
      }
    }
    if (path.startsWith('/zones/zone/email/routing/rules')) {
      const id = decodeURIComponent((path.split('/rules/')[1] ?? '').split('?')[0]);
      const rule = body && { enabled: body.enabled, to: body.matchers[0].value, forward: body.actions[0].value[0] };
      if (method === 'GET') {
        return ok([...cf.rules.entries()].map(([ruleId, r]) => ({ id: ruleId, name: r.name ?? `Philview staff: ${r.to}`, matchers: [{ type: 'literal', field: 'to', value: r.to }] })));
      }
      // Real Cloudflare (production logs, 2026-10-21): no rule to an inbox nobody has confirmed.
      if ((method === 'POST' || method === 'PUT') && !cf.destinations.some((d) => d.email === rule.forward && d.verified)) {
        return new Response(JSON.stringify({ success: false, errors: [{ code: 2008, message: 'Destination address is not verified' }] }), { status: 400 });
      }
      if (method === 'POST') {
        const newId = `rule-${cf.nextId++}`;
        cf.rules.set(newId, rule);
        return ok({ id: newId });
      }
      if (method === 'PUT') {
        cf.rules.set(id, rule);
        return ok(null);
      }
      if (method === 'DELETE') {
        cf.rules.delete(id);
        return ok(null);
      }
    }
    return new Response(JSON.stringify({ success: false, errors: [{ code: 1, message: `unexpected ${method} ${path}` }] }), { status: 400 });
  };
  const cfg: EmailRoutingConfig = { token: 't', accountId: 'acct', zoneId: 'zone', fetchImpl: fetchImpl as unknown as typeof fetch };
  return { cf, cfg };
}

/** Just the Firestore surface staffMailServer uses. */
function fakeDb() {
  const docs = new Map<string, Record<string, unknown>>();
  const db = {
    collection: (name: string) => ({
      doc: (id: string) => {
        const key = `${name}/${id}`;
        return {
          get: async () => ({ exists: docs.has(key), data: () => docs.get(key) }),
          set: async (data: Record<string, unknown>) => void docs.set(key, { ...data }),
          update: async (data: Record<string, unknown>) => void docs.set(key, { ...docs.get(key), ...data }),
          delete: async () => void docs.delete(key),
        };
      },
      where: (field: string, _op: string, value: unknown) => ({
        get: async () => ({
          docs: [...docs.entries()]
            .filter(([k, v]) => k.startsWith(`${name}/`) && v[field] === value)
            .map(([k, v]) => ({ id: k.slice(name.length + 1), data: () => v })),
        }),
        limit: () => ({
          get: async () => ({
            empty: ![...docs.entries()].some(([k, v]) => k.startsWith(`${name}/`) && v[field] === value),
          }),
        }),
      }),
    }),
  };
  return { db: db as unknown as Firestore, docs };
}

/** The person clicks Cloudflare's confirmation link. */
const confirm = (email: string) => {
  for (const d of cf.destinations) if (d.email === email) d.verified = '2026-10-22T00:00:00Z';
};

let cf: ReturnType<typeof fakeCloudflare>['cf'];
let cfg: EmailRoutingConfig;
let db: Firestore;
let docs: Map<string, Record<string, unknown>>;

beforeEach(() => {
  ({ cf, cfg } = fakeCloudflare());
  ({ db, docs } = fakeDb());
});

describe('provisionStaffMailForward', () => {
  it('records an unconfirmed inbox as pending, with no rule, instead of failing (2026-10-21 logs)', async () => {
    const status = await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'Maria@philview.org', forwardTo: 'Maria@gmail.com', now: 'T1' });
    expect(status).toEqual({ state: 'awaiting-confirmation', forwardTo: 'm***a@gmail.com' });
    expect(cf.destinations.map((d) => d.email)).toEqual(['maria@gmail.com']);
    expect(cf.rules.size).toBe(0);
    expect(docs.get('staffMailForwards/u1')).toMatchObject({ address: 'maria@philview.org', forwardTo: 'maria@gmail.com', ruleId: null, pending: true, enabled: true, createdAt: 'T1' });
  });

  it('adds the rule once the inbox is confirmed, for any Gmail, not only one confirmed before', async () => {
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'maria@gmail.com' });
    expect(await activatePendingForwards(db, cfg, ['u1'])).toBe(0);
    confirm('maria@gmail.com');
    expect(await activatePendingForwards(db, cfg, ['u1'])).toBe(1);
    expect([...cf.rules.values()]).toEqual([{ enabled: true, to: 'maria@philview.org', forward: 'maria@gmail.com' }]);
    expect(docs.get('staffMailForwards/u1')).toMatchObject({ pending: false });
    expect(await activatePendingForwards(db, cfg, ['u1'])).toBe(0);
  });

  it('creates the rule at once for an inbox that is already confirmed', async () => {
    cf.destinations.push({ id: 'dest-old', email: 'maria@gmail.com', verified: 'earlier' });
    const status = await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'maria@gmail.com' });
    expect(status.state).toBe('active');
    expect(cf.rules.size).toBe(1);
    expect(docs.get('staffMailForwards/u1')).toMatchObject({ pending: false });
  });

  it('reuses a rule a deleted account left on the same address instead of adding a second', async () => {
    cf.destinations.push({ id: 'dest-old', email: 'new@gmail.com', verified: 'earlier' });
    cf.rules.set('rule-left', { enabled: true, to: 'director@philview.org', forward: 'someone@gmail.com' });
    await provisionStaffMailForward(db, cfg, { uid: 'u9', address: 'director@philview.org', forwardTo: 'new@gmail.com' });
    expect([...cf.rules.entries()]).toEqual([['rule-left', { enabled: true, to: 'director@philview.org', forward: 'new@gmail.com' }]]);
  });

  it('never takes over a rule someone made by hand in Cloudflare', async () => {
    cf.destinations.push({ id: 'dest-old', email: 'new@gmail.com', verified: 'earlier' });
    cf.rules.set('rule-hand', { enabled: true, to: 'director@philview.org', forward: 'boss@gmail.com', name: 'hand made' });
    await provisionStaffMailForward(db, cfg, { uid: 'u9', address: 'director@philview.org', forwardTo: 'new@gmail.com' });
    expect(cf.rules.get('rule-hand')?.forward).toBe('boss@gmail.com');
    expect(cf.rules.size).toBe(2);
  });

  it('switches the old rule off while a re-point waits for the new inbox', async () => {
    cf.destinations.push({ id: 'dest-old', email: 'old@gmail.com', verified: 'earlier' });
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'old@gmail.com' });
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'new@gmail.com' });
    expect([...cf.rules.values()][0]).toMatchObject({ enabled: false });
  });

  it('undoes an activation when the account was deleted meanwhile', async () => {
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'maria@gmail.com' });
    confirm('maria@gmail.com');
    const realGet = db.collection('staffMailForwards').doc('u1').get;
    let reads = 0;
    const original = db.collection.bind(db);
    (db as unknown as { collection: (n: string) => unknown }).collection = (name: string) => {
      const col = original(name) as ReturnType<typeof original>;
      if (name !== 'staffMailForwards') return col;
      return { ...col, doc: (id: string) => {
        const ref = col.doc(id);
        return { ...ref, get: async () => (++reads > 1 ? { exists: false, data: () => undefined } : ref.get()) };
      } };
    };
    void realGet;
    expect(await activatePendingForwards(db, cfg, ['u1'])).toBe(0);
    expect(cf.rules.size).toBe(0);
  });

  it('activates every pending forward on the cron path (no uid list)', async () => {
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'a@philview.org', forwardTo: 'a@gmail.com' });
    await provisionStaffMailForward(db, cfg, { uid: 'u2', address: 'b@philview.org', forwardTo: 'b@gmail.com' });
    confirm('a@gmail.com');
    expect(await activatePendingForwards(db, cfg)).toBe(1);
    expect([...cf.rules.values()].map((r) => r.to)).toEqual(['a@philview.org']);
  });

  it('re-points the same rule instead of adding a second, and drops the inbox no one uses any more', async () => {
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'old@gmail.com', now: 'T1' });
    confirm('old@gmail.com');
    await activatePendingForwards(db, cfg, ['u1']);
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'new@gmail.com', now: 'T2' });
    confirm('new@gmail.com');
    await activatePendingForwards(db, cfg, ['u1']);
    expect(cf.rules.size).toBe(1);
    expect([...cf.rules.values()][0].forward).toBe('new@gmail.com');
    expect(cf.destinations.map((d) => d.email)).toEqual(['new@gmail.com']);
    expect(docs.get('staffMailForwards/u1')).toMatchObject({ createdAt: 'T1' });
  });

  it('refuses an address outside philview.org, and a philview.org inbox, before calling Cloudflare', async () => {
    await expect(provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'x@gmail.com', forwardTo: 'y@gmail.com' })).rejects.toBeInstanceOf(StaffMailInputError);
    await expect(provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'x@philview.org', forwardTo: 'y@philview.org' })).rejects.toBeInstanceOf(StaffMailInputError);
    expect(cf.log).toEqual([]);
  });
});

describe('readStaffMailForwardStatuses', () => {
  it('reports every uid with one Cloudflare listing, masked', async () => {
    cf.destinations.push({ id: 'dest-old', email: 'maria@gmail.com', verified: '2026-10-01T00:00:00Z' });
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'maria@gmail.com' });
    cf.log.length = 0;
    const statuses = await readStaffMailForwardStatuses(db, cfg, ['u1', 'u2']);
    expect(statuses).toEqual({
      u1: { state: 'active', forwardTo: 'm***a@gmail.com' },
      u2: { state: 'not-set-up', forwardTo: null },
    });
    expect(cf.log).toEqual(['GET /accounts/acct/email/routing/addresses']);
  });

  it('turns a confirmed pending forward on while reading the list', async () => {
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'maria@gmail.com' });
    expect((await readStaffMailForwardStatuses(db, cfg, ['u1'])).u1.state).toBe('awaiting-confirmation');
    confirm('maria@gmail.com');
    expect((await readStaffMailForwardStatuses(db, cfg, ['u1'])).u1.state).toBe('active');
    expect(cf.rules.size).toBe(1);
  });

  it('says not-configured for everyone, with no calls, when Cloudflare is not connected', async () => {
    expect(await readStaffMailForwardStatuses(db, null, ['u1'])).toEqual({ u1: { state: 'not-configured', forwardTo: null } });
  });
});

describe('archive, resend and delete', () => {
  beforeEach(async () => {
    await provisionStaffMailForward(db, cfg, { uid: 'u1', address: 'maria@philview.org', forwardTo: 'maria@gmail.com' });
    confirm('maria@gmail.com');
    await activatePendingForwards(db, cfg, ['u1']);
  });

  it('pauses and resumes the rule, and reports paused', async () => {
    expect(await setStaffMailForwardEnabled(db, cfg, 'u1', false)).toBe(true);
    expect([...cf.rules.values()][0].enabled).toBe(false);
    expect((await readStaffMailForwardStatuses(db, cfg, ['u1'])).u1.state).toBe('paused');
    await setStaffMailForwardEnabled(db, cfg, 'u1', true);
    expect([...cf.rules.values()][0].enabled).toBe(true);
    expect(await setStaffMailForwardEnabled(db, cfg, 'nobody', false)).toBe(false);
  });

  it('re-creates an unconfirmed destination to mail a fresh link, and leaves a confirmed one alone', async () => {
    cf.destinations[0].verified = null;
    const first = cf.destinations[0].id;
    expect(await resendStaffMailConfirmation(db, cfg, 'u1')).toBe('sent');
    expect(cf.destinations).toHaveLength(1);
    expect(cf.destinations[0].id).not.toBe(first);
    expect(docs.get('staffMailForwards/u1')?.destinationId).toBe(cf.destinations[0].id);
    cf.destinations[0].verified = 'now';
    expect(await resendStaffMailConfirmation(db, cfg, 'u1')).toBe('already-confirmed');
  });

  it('removes the rule, the record and the unused inbox on permanent deletion', async () => {
    expect(await removeStaffMailForward(db, cfg, 'u1')).toBe(true);
    expect(cf.rules.size).toBe(0);
    expect(cf.destinations).toHaveLength(0);
    expect(docs.has('staffMailForwards/u1')).toBe(false);
  });

  it('keeps an inbox another staff address still forwards to', async () => {
    await provisionStaffMailForward(db, cfg, { uid: 'u2', address: 'maria.two@philview.org', forwardTo: 'maria@gmail.com' });
    await removeStaffMailForward(db, cfg, 'u1');
    expect(cf.destinations.map((d) => d.email)).toEqual(['maria@gmail.com']);
    expect(cf.rules.size).toBe(1);
  });
});
