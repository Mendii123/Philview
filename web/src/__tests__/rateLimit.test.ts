import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  Timestamp: { fromMillis: (ms: number) => ({ toMillis: () => ms }) },
}));

import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

type FakeDoc = { count: number };

function makeFakeDb(initial: Record<string, FakeDoc> = {}) {
  const store: Record<string, FakeDoc> = { ...initial };
  const db = {
    collection: () => ({
      doc: (id: string) => ({ id }),
    }),
    runTransaction: async (fn: (tx: {
      get: (ref: { id: string }) => Promise<{ exists: boolean; data: () => FakeDoc | undefined }>;
      set: (ref: { id: string }, data: FakeDoc) => void;
      update: (ref: { id: string }, data: Partial<FakeDoc>) => void;
    }) => Promise<number>) => {
      const tx = {
        get: async (ref: { id: string }) => ({
          exists: ref.id in store,
          data: () => store[ref.id],
        }),
        set: (ref: { id: string }, data: FakeDoc) => {
          store[ref.id] = data;
        },
        update: (ref: { id: string }, data: Partial<FakeDoc>) => {
          store[ref.id] = { ...store[ref.id], ...data } as FakeDoc;
        },
      };
      return fn(tx);
    },
  };
  return db;
}

describe('checkRateLimit', () => {
  it('allows and counts the first request in a window', async () => {
    const db = makeFakeDb();
    const result = await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    expect(result).toMatchObject({ limited: false, count: 1, limit: 3 });
  });

  it('stays under the limit for requests below it', async () => {
    const db = makeFakeDb();
    await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    const result = await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    expect(result).toMatchObject({ limited: false, count: 2, limit: 3 });
  });

  it('flags the request that crosses the limit', async () => {
    const db = makeFakeDb();
    for (let i = 0; i < 3; i++) {
      await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    }
    const result = await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    expect(result).toMatchObject({ limited: true, count: 4, limit: 3 });
  });

  it('keys different identities independently', async () => {
    const db = makeFakeDb();
    for (let i = 0; i < 3; i++) {
      await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    }
    const result = await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid2', limit: 3, windowSeconds: 60 });
    expect(result).toMatchObject({ limited: false, count: 1 });
  });

  it('resets the count in a new window', async () => {
    const db = makeFakeDb();
    const nowSpy = vi.spyOn(Date, 'now');
    nowSpy.mockReturnValue(0);
    await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    nowSpy.mockReturnValue(61_000);
    const result = await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    nowSpy.mockRestore();
    expect(result).toMatchObject({ limited: false, count: 1 });
  });

  it('fails open when the transaction throws', async () => {
    const db = {
      collection: () => ({ doc: (id: string) => ({ id }) }),
      runTransaction: async () => { throw new Error('boom'); },
    };
    const result = await checkRateLimit({ db: db as never, route: 'chat', identity: 'uid1', limit: 3, windowSeconds: 60 });
    expect(result.limited).toBe(false);
  });
});

/**
 * Q65 — App Hosting APPENDS three entries to `x-forwarded-for`: the visitor, its own load balancer
 * (35.219.201.39, constant) and a Google front end (varying). These chains are real, read back from
 * production logs on 2026-09-23 for one machine whose public address was 120.29.78.17.
 */
describe('checkRateLimit window offset (Philip daily cap)', () => {
  const DAY = 86_400;
  const PHT = 8 * 3600;

  it('resets a one-day window at midnight Philippine time, not 08:00', async () => {
    vi.useFakeTimers();
    try {
      const db = makeFakeDb();
      // 2026-10-03 23:59 PHT = 15:59 UTC, then 00:01 PHT on the 4th = 16:01 UTC.
      vi.setSystemTime(new Date('2026-10-03T15:59:00Z'));
      await checkRateLimit({ db: db as never, route: 'philip-daily', identity: 'uid1', limit: 1, windowSeconds: DAY, windowOffsetSeconds: PHT });
      const sameDay = await checkRateLimit({ db: db as never, route: 'philip-daily', identity: 'uid1', limit: 1, windowSeconds: DAY, windowOffsetSeconds: PHT });
      expect(sameDay.limited).toBe(true);
      expect(sameDay.retryAfterSeconds).toBe(60);

      vi.setSystemTime(new Date('2026-10-03T16:01:00Z'));
      const nextDay = await checkRateLimit({ db: db as never, route: 'philip-daily', identity: 'uid1', limit: 1, windowSeconds: DAY, windowOffsetSeconds: PHT });
      expect(nextDay.limited).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('without an offset a day still starts at 00:00 UTC (unchanged for every other caller)', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-10-03T23:00:00Z'));
      const result = await checkRateLimit({ db: makeFakeDb() as never, route: 'x', identity: 'u', limit: 5, windowSeconds: DAY });
      expect(result.retryAfterSeconds).toBe(3600);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('getClientIp', () => {
  const PLAIN = '120.29.78.17,35.219.201.39,64.233.173.33';
  const OTHER_FRONT_END = '120.29.78.17,35.219.201.39,192.178.8.133';
  const SPOOFED = '198.51.100.77,120.29.78.17,35.219.201.39,64.233.173.201';

  it('reads the visitor third from the right, not the constant load balancer second from it', () => {
    expect(getClientIp(new Headers({ 'x-forwarded-for': PLAIN }))).toBe('120.29.78.17');
  });

  it('gives one visitor ONE identity whichever Google front end carried the request', () => {
    // The bug: keying on the last hop spread a single visitor across Google's pool, so no per-IP
    // limit ever filled.
    expect(getClientIp(new Headers({ 'x-forwarded-for': OTHER_FRONT_END }))).toBe('120.29.78.17');
  });

  it('ignores an address the caller supplies, because the platform appends to the RIGHT of it', () => {
    expect(getClientIp(new Headers({ 'x-forwarded-for': SPOOFED }))).toBe('120.29.78.17');
  });

  it('uses the first entry of a short chain, which only arrives off-platform (local dev, tests)', () => {
    expect(getClientIp(new Headers({ 'x-forwarded-for': '::1' }))).toBe('::1');
  });

  it('falls back to "unknown" when the header is absent', () => {
    expect(getClientIp(new Headers())).toBe('unknown');
  });

  it('never writes an address to a log, whatever the request carries', () => {
    // The Privacy Policy says rate-limit records hold the visitor's IP and expire; it promises
    // nothing about logs, so none are written. The Q65 chain probe that did is gone.
    const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
    const spies = methods.map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    getClientIp(new Headers({ 'x-forwarded-for': SPOOFED, 'x-philview-chain-probe': '1' }));
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});
