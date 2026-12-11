import { describe, it, expect } from 'vitest';
import {
  detectAccountNeed,
  findPropertiesInText,
  isPlaceholderPrice,
  loadAccountFacts,
  loadPublicFacts,
  publishedPrice,
  resolveFocusProperties,
} from '@/lib/philip/facts';
import { createPhilipRuntime } from '@/lib/philip/runtime';
import { CACHE_FRESH_MS, CACHE_STALE_MS } from '@/lib/philip/config';
import { FIXTURE_UID, fixtureData, makeLot, makeProperty, recordingDataSource } from './helpers/fakePhilipData';

const CATALOGUE = [
  makeProperty({ id: 'vh', name: 'Villa Hasen', price: 12_900_000 }),
  makeProperty({ id: 'mh2', name: 'Malolos Home II', price: 11_200_000 }),
  makeProperty({ id: 'lth', name: 'Le Top House', price: 11_750_000, status: 'Reserved' }),
  makeProperty({ id: 'oqm', name: 'Oakwood Quartz Mansion', price: 19_800_000, status: 'Sold' }),
  makeProperty({ id: 'tv', name: 'Tierra Vista', price: 14_500_000 }),
  makeProperty({ id: 'sh', name: 'Summerfield Home', price: 69_696_969 }),
  makeProperty({ id: 'zh', name: 'Zulueta House', price: 0 }),
];
const names = (text: string) => findPropertiesInText(text, CATALOGUE).map((p) => p.name);

describe('data-quality layer (red team: production listings carry placeholders)', () => {
  it('a price <= 0, missing, or a placeholder is "not published"', () => {
    expect(isPlaceholderPrice(0)).toBe(true);
    expect(isPlaceholderPrice(-5)).toBe(true);
    expect(isPlaceholderPrice(undefined)).toBe(true);
    expect(isPlaceholderPrice(Number.NaN)).toBe(true);
    expect(isPlaceholderPrice(69_696_969)).toBe(true);
    expect(isPlaceholderPrice(12_121_212)).toBe(true); // a typed repeat, not a price
    expect(isPlaceholderPrice(14_500_000)).toBe(false);
    expect(isPlaceholderPrice(11_200_000)).toBe(false);
    expect(publishedPrice(CATALOGUE[5])).toBeNull();
    expect(publishedPrice(CATALOGUE[6])).toBeNull();
    expect(publishedPrice(CATALOGUE[4])).toBe(14_500_000);
  });
});

describe('listing resolver: full names and distinctive tokens only (red team)', () => {
  it('resolves names, misspellings of long tokens, and Taglish questions', () => {
    expect(names('What is the price of Tierra Vista?')).toEqual(['Tierra Vista']);
    expect(names('magkano yung tiera vista')).toEqual(['Tierra Vista']);
    expect(names('how much is villa hasen')).toEqual(['Villa Hasen']);
    expect(names('Is Le Top House available?')).toEqual(['Le Top House']);
    expect(names('tell me about Malolos Home II')).toEqual(['Malolos Home II']);
    expect(names('tell me about malolos home 2')).toEqual(['Malolos Home II']);
    expect(names('is oakwood sold?')).toEqual(['Oakwood Quartz Mansion']);
    expect(names('how much is zulueta')).toEqual(['Zulueta House']);
  });

  it('never resolves estate, generic or short words to a listing', () => {
    expect(names('magkano ang lot sa Malolos Heights?')).toEqual([]);
    expect(names('How much does a house cost here?')).toEqual([]);
    expect(names('I want a home in Malolos')).toEqual([]);
    expect(names('take me to the top of the page')).toEqual([]);
    expect(names('Do you have a villa?')).toEqual([]);
    expect(names('how far is Vista Mall from the estate?')).toEqual([]);
    expect(names('is it near the highway?')).toEqual([]);
  });

  it('carries the listing over from recent turns only for a follow-up, else uses the open page', () => {
    const history = [
      { role: 'user' as const, content: 'Tell me about Villa Hasen' },
      { role: 'assistant' as const, content: 'Villa Hasen is a house and lot in Malolos Heights Estate.' },
    ];
    expect(resolveFocusProperties(CATALOGUE, 'how much is it?', history).map((p) => p.id)).toEqual(['vh']);
    expect(resolveFocusProperties(CATALOGUE, 'What documents do I need to buy a house as a self-employed person?', history)).toEqual([]);
    expect(resolveFocusProperties(CATALOGUE, 'how much is this one?', [], 'tv').map((p) => p.id)).toEqual(['tv']);
    expect(resolveFocusProperties(CATALOGUE, 'how much is this house?', history, 'tv').map((p) => p.id)).toEqual(['tv']);
    expect(resolveFocusProperties(CATALOGUE, 'how much is Villa Hasen?', history, 'tv').map((p) => p.id)).toEqual(['vh']);
  });
});

describe('account need (first person + an account topic, English and Tagalog)', () => {
  it('detects the sections a question is about', () => {
    expect([...detectAccountNeed('what is my balance?')]).toEqual(expect.arrayContaining(['balance', 'schedule']));
    expect([...detectAccountNeed('When is my next appointment?')]).toEqual(['appointments']);
    expect([...detectAccountNeed('Do I have a quotation?')]).toEqual(['quotations']);
    expect([...detectAccountNeed('magkano pa ang hulog ko?')]).toEqual(expect.arrayContaining(['balance']));
    expect([...detectAccountNeed('Cancel my appointment')]).toEqual(['appointments']);
  });

  it('reads nothing private for a general question, and follows the topic into a short follow-up', () => {
    expect(detectAccountNeed('How much is Tierra Vista?').size).toBe(0);
    expect(detectAccountNeed('What are your office hours?').size).toBe(0);
    const history = [{ role: 'user' as const, content: 'When is my next payment due?' }];
    expect([...detectAccountNeed('and how much is it?', history)]).toEqual(expect.arrayContaining(['balance']));
  });
});

describe('public facts: cache, stale snapshot, cold start, single flight', () => {
  const catalogue = [makeProperty({ id: 'tv', name: 'Tierra Vista', price: 14_500_000 })];
  const lots = [makeLot({ id: 'l1' })];

  it('reads once, then serves the cache while fresh', async () => {
    const runtime = createPhilipRuntime();
    const { data, calls } = recordingDataSource({ getCatalogue: async () => catalogue, getLots: async () => lots });
    const first = await loadPublicFacts(data, { coldWaitUntilMs: Date.now() + 1000, runtime });
    const second = await loadPublicFacts(data, { coldWaitUntilMs: Date.now() + 1000, runtime });
    expect(first.catalogue).toMatchObject({ state: 'loaded', stale: false });
    expect(second.catalogue.state).toBe('loaded');
    expect(calls.filter((c) => c.startsWith('getCatalogue'))).toHaveLength(1);
  });

  it('retries a failed read once before giving up (red team: cold-start tolerance)', async () => {
    let attempts = 0;
    const { data } = recordingDataSource({
      getCatalogue: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('cold gRPC channel');
        return catalogue;
      },
      getLots: async () => lots,
    });
    const facts = await loadPublicFacts(data, { coldWaitUntilMs: Date.now() + 3000, runtime: createPhilipRuntime() });
    expect(attempts).toBe(2);
    expect(facts.catalogue.state).toBe('loaded');
  });

  it('on a cold instance waits past FACTS_TIMEOUT_MS for a slow first read instead of reporting COULD NOT CHECK', async () => {
    let clock = 0;
    const runtime = createPhilipRuntime();
    const { data } = recordingDataSource({
      getCatalogue: () => new Promise((resolve) => setTimeout(() => resolve(catalogue), 30)),
      getLots: async () => lots,
    });
    // The fake clock says the cold-wait deadline is far away; the real timers settle in ~30 ms.
    const facts = await loadPublicFacts(data, { coldWaitUntilMs: 6_500, runtime, clock: () => clock });
    clock += 1;
    expect(facts.catalogue.state).toBe('loaded');
  });

  it('serves the last good snapshot, stamped stale, while Firestore fails, and COULD NOT CHECK after 15 minutes', async () => {
    let now = 1_000_000;
    const runtime = createPhilipRuntime();
    runtime.catalogue = { data: catalogue, at: now };
    runtime.lots = { data: lots, at: now };
    const failing = recordingDataSource({
      getCatalogue: async () => { throw new Error('down'); },
      getLots: async () => { throw new Error('down'); },
    }).data;
    now += CACHE_FRESH_MS + 1;
    const stale = await loadPublicFacts(failing, { coldWaitUntilMs: now, runtime, clock: () => now });
    expect(stale.catalogue).toMatchObject({ state: 'loaded', stale: true, asOfMs: 1_000_000 });
    now = 1_000_000 + CACHE_STALE_MS + 1;
    const gone = await loadPublicFacts(failing, { coldWaitUntilMs: now, runtime, clock: () => now });
    expect(gone.catalogue.state).toBe('unavailable');
  });
});

describe("the customer's own records: verified uid only, tri-state", () => {
  it('reads only the requested sections, only for the verified uid, from accountBalances', async () => {
    const { data, db } = fixtureData();
    const facts = await loadAccountFacts(data, 'verified', FIXTURE_UID, new Set(['balance', 'quotations']));
    expect(facts.sections.balance.state).toBe('loaded');
    if (facts.sections.balance.state === 'loaded') {
      expect(facts.sections.balance.data.source).toBe('accountBalances');
      expect(facts.sections.balance.data.record.totalDue).toBe(12_275_917.13);
    }
    expect(facts.sections.quotations.state).toBe('loaded');
    expect(facts.sections.appointments.state).toBe('not-loaded');
    const paths = db.readLog.map((r) => r.path);
    expect(paths).toContain(`accountBalances/${FIXTURE_UID}`);
    expect(paths.some((p) => p.startsWith('appointments'))).toBe(false);
    expect(db.writeAttempts).toEqual([]);
  });

  it('reads nothing at all without a verified, non-archived uid', async () => {
    for (const access of ['not-signed-in', 'could-not-verify', 'archived'] as const) {
      const { data, calls } = recordingDataSource();
      const facts = await loadAccountFacts(data, access, null, new Set(['balance', 'appointments']));
      expect(calls).toEqual([]);
      expect(facts.sections.balance.state).toBe('not-loaded');
    }
  });

  it('an empty read is NONE ON RECORD; a failed or slow read is COULD NOT CHECK, never "none"', async () => {
    const { data } = recordingDataSource({
      getAppointments: async () => [],
      getQuotations: async () => { throw new Error('boom'); },
      getInquiries: () => new Promise(() => undefined),
    });
    const facts = await loadAccountFacts(data, 'verified', 'u1', new Set(['appointments', 'quotations', 'requests']), 20);
    expect(facts.sections.appointments.state).toBe('none');
    expect(facts.sections.quotations.state).toBe('unavailable');
    expect(facts.sections.requests.state).toBe('unavailable');
  });
});
