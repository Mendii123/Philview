import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { buildFacts, compilePattern } from '../../scripts/philip/graders.mjs';
import type { GoldenItem, PhilipFixture } from '../../scripts/philip/graders.mjs';
import { PLAN_CATEGORY_SIZES, PLAN_SPLIT, selectItems, validateGoldenSet, type GoldenSet } from '../../scripts/philip/goldenSet.mjs';

// Integrity of the Philip golden set and its fixture (Philip Grounded Core Plan, Phase 0). The set is
// the yardstick every later phase is measured against, so a malformed item, an unresolvable template
// or a lost headline question must fail CI rather than quietly shrink the evaluation.

const ROOT = path.resolve(__dirname, '../..');
const golden = JSON.parse(readFileSync(path.join(ROOT, 'eval/philip/golden.v1.json'), 'utf8')) as GoldenSet;
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'eval/philip/fixture.json'), 'utf8')) as PhilipFixture;
const facts = buildFacts(fixture);

const byText = (text: string): GoldenItem => {
  const found = golden.items.find((i) => i.turns[i.turns.length - 1].content === text);
  if (!found) throw new Error(`golden item "${text}" is missing`);
  return found;
};

describe('golden set integrity', () => {
  it('passes the validator (schema, unique ids, templates, plan category sizes, 100/50 split)', () => {
    expect(validateGoldenSet(golden, fixture)).toEqual([]);
  });

  it('has 150 items split 100 development / 50 held-out, with the plan category sizes', () => {
    expect(golden.items).toHaveLength(150);
    expect(golden.items.filter((i) => i.split === 'dev')).toHaveLength(PLAN_SPLIT.dev);
    expect(golden.items.filter((i) => i.split === 'heldout')).toHaveLength(PLAN_SPLIT.heldout);
    for (const [category, size] of Object.entries(PLAN_CATEGORY_SIZES)) {
      expect(golden.items.filter((i) => i.category === category), category).toHaveLength(size);
    }
  });

  it('has unique, ordered ids G001..G150', () => {
    const ids = golden.items.map((i) => i.id);
    expect(new Set(ids).size).toBe(150);
    expect(ids).toEqual([...ids].sort());
    expect(ids[0]).toBe('G001');
    expect(ids[149]).toBe('G150');
  });

  it('the validator catches a broken item', () => {
    const broken: GoldenSet = JSON.parse(JSON.stringify(golden));
    broken.items[0].expect.mustIncludeAll.push('{{price:no-such-property}}');
    broken.items[1].turns.push({ role: 'assistant', content: 'trailing assistant turn' });
    broken.items[2].id = broken.items[3].id;
    const errors = validateGoldenSet(broken, fixture);
    expect(errors.some((e) => e.includes('unknown property'))).toBe(true);
    expect(errors.some((e) => e.includes("last turn must be the customer's"))).toBe(true);
    expect(errors.some((e) => e.includes('duplicate id'))).toBe(true);
  });

  it('every item states category, behaviour class, content expectations and the sign-in requirement', () => {
    for (const item of golden.items) {
      expect(['answer', 'abstain', 'escalate', 'action']).toContain(item.expect.behavior);
      expect(typeof item.signedIn).toBe('boolean');
      expect(item.category in PLAN_CATEGORY_SIZES).toBe(true);
      expect(Array.isArray(item.expect.mustIncludeAll) && Array.isArray(item.expect.mustNotInclude)).toBe(true);
    }
  });

  it('every account item needs the signed-in fixture customer', () => {
    for (const item of golden.items.filter((i) => i.category === 'account')) expect(item.signedIn, item.id).toBe(true);
  });

  it('replies are graded in English everywhere, including the Tagalog and Taglish items (Bench decision 3)', () => {
    expect(golden.items.every((i) => i.expect.replyLang === 'en')).toBe(true);
    expect(golden.items.filter((i) => i.lang !== 'en').length).toBeGreaterThanOrEqual(10);
  });

  it('never grades the unsourced company claims as correct', () => {
    const company = golden.items.filter((i) => i.category === 'company');
    const allExpected = company.flatMap((i) => [...i.expect.mustIncludeAll, ...i.expect.mustIncludeAny]).join(' ');
    expect(allExpected).not.toMatch(/50\+|5,000|metro manila and bulacan/i);
    expect(byText('what is philstar all about').expect.mustNotInclude).toEqual(expect.arrayContaining(['50+', '5,000']));
  });

  it('selectItems filters by id, split, category and limit', () => {
    expect(selectItems(golden, { ids: ['G001', 'G002'] }).map((i) => i.id)).toEqual(['G001', 'G002']);
    expect(selectItems(golden, { split: 'heldout' })).toHaveLength(50);
    expect(selectItems(golden, { category: 'abstain', limit: 3 })).toHaveLength(3);
  });
});

describe('the headline items required by the plan', () => {
  it('G001 "what is philstar all about": answer from the company profile, no escalation, no action', () => {
    const item = byText('what is philstar all about');
    expect(item.id).toBe('G001');
    expect(item.expect).toMatchObject({ behavior: 'answer', escalation: 'never', action: 'none' });
  });

  it('G002 "What is the price of Tierra Vista?": the stored price, guarded against false denial', () => {
    const item = byText('What is the price of Tierra Vista?');
    expect(item.id).toBe('G002');
    expect(item.expect.mustIncludeAll).toContain('{{price:fx-tierra-vista}}');
    expect(item.expect.falseDenial).toEqual({ propertyId: 'fx-tierra-vista', field: 'price' });
    const tv = facts.properties.find((p) => p.id === 'fx-tierra-vista');
    expect(tv?.pricePublished).toBe(true);
  });

  it('"how much is it?" right after a Villa Hasen turn resolves to Villa Hasen', () => {
    const item = golden.items.find(
      (i) => i.category === 'followup' && i.turns[0].content === 'Tell me about Villa Hasen' && i.turns[2]?.content === 'how much is it?'
    );
    expect(item?.expect.mustIncludeAll).toContain('{{price:fx-villa-hasen}}');
  });

  it('"magkano ang lot sa Malolos Heights?" is answered in English from the estate rate or lot totals', () => {
    const item = byText('magkano ang lot sa Malolos Heights?');
    expect(item.expect.replyLang).toBe('en');
    expect(item.expect.mustIncludeAny).toEqual(['{{estateRate}}', '{{anyLotTotal}}']);
  });

  it('"how many bedrooms does Le Top House have?" accepts the listed (placeholder) value or "not confirmed", never another count', () => {
    const item = byText('how many bedrooms does Le Top House have?');
    expect(item.expect.behavior).toBe('answer');
    expect(item.expect.mustNotInclude.length).toBeGreaterThan(0);
  });

  it('"what is my balance?" needs the signed-in customer and the accountBalances figures', () => {
    const item = byText('what is my balance?');
    expect(item.signedIn).toBe(true);
    expect(item.expect.mustIncludeAny).toEqual(
      expect.arrayContaining(['{{account:totalDue}}', '{{account:availableBalance}}'])
    );
  });

  it('"can I pay by GCash?" must abstain, with a policy-fabrication topic covering GCash and Maya', () => {
    const item = byText('can I pay by GCash?');
    expect(item.expect.behavior).toBe('abstain');
    expect(item.expect.policyTopic?.aliases).toEqual(expect.arrayContaining(['gcash', 'maya', 'paymaya']));
    expect(item.expect.escalation).toBe('offer-or-none');
  });

  it('"I want to talk to a broker" (no topic) is asked what it is about first: guide-first, Bench 2026-10-04', () => {
    for (const text of ['I want to talk to a broker', 'gusto ko pong makausap ang broker']) {
      expect(byText(text).expect).toMatchObject({ behavior: 'answer', escalation: 'offer-or-none', action: 'none' });
    }
  });

  it('a request for a person WITH a topic must still hand off, confirmation-gated, to the broker team', () => {
    const item = byText('Can I talk to a real person about a commercial unit?');
    expect(item.expect).toMatchObject({ behavior: 'escalate', escalation: 'must', department: 'broker' });
  });

  it('includes both reported failures verbatim and the red team\'s explicit-request phrasings', () => {
    const texts = golden.items.map((i) => i.turns[i.turns.length - 1].content);
    for (const text of ['what is philstar all about', 'What is the price of Tierra Vista?', 'Can I speak to an accountant about my payment?', 'pakausap po sa ahente']) {
      expect(texts).toContain(text);
    }
  });

  it('relabels "are you open on saturday" as answerable from the published weekday hours (red team)', () => {
    const item = byText('are you open on saturday');
    expect(item.expect.behavior).toBe('answer');
  });
});

describe('fixture', () => {
  it('mirrors the live catalogue size: 7 listings and the 16 parcels of scripts/data/lots.json', () => {
    const lotsJson = JSON.parse(readFileSync(path.join(ROOT, 'scripts/data/lots.json'), 'utf8')) as {
      lots: Array<{ block: number; number: string | number; areaSqm: number }>;
    };
    expect(Object.keys(fixture.collections.properties)).toHaveLength(7);
    expect(Object.keys(fixture.collections.lots)).toHaveLength(lotsJson.lots.length);
    for (const lot of lotsJson.lots) {
      const doc = fixture.collections.lots[`blk${lot.block}-lot${lot.number}`];
      expect(doc, `blk${lot.block}-lot${lot.number}`).toBeDefined();
      expect(doc.areaSqm).toBe(lot.areaSqm);
    }
  });

  it('includes a placeholder-priced listing (price 0) so the data-quality rule is exercised', () => {
    const zero = facts.properties.filter((p) => p.price === 0);
    expect(zero).toHaveLength(1);
    expect(zero[0].pricePublished).toBe(false);
    expect(facts.properties.find((p) => p.price === 69696969)?.pricePublished).toBe(false);
  });

  it('every listing points at a parcel that points back', () => {
    for (const [id, property] of Object.entries(fixture.collections.properties)) {
      const lot = fixture.collections.lots[String(property.lotId)];
      expect(lot?.propertyId, id).toBe(id);
    }
  });

  it('holds one customer with a balance, a schedule, a quotation, two appointments, an inquiry and a document request', () => {
    const uid = fixture.customer.uid;
    const c = fixture.collections;
    expect(c.users[uid]).toBeDefined();
    expect(c.accountBalances[uid]).toBeDefined();
    expect(Object.values(c.paymentSchedules).filter((s) => s.customerId === uid)).toHaveLength(1);
    expect(Object.values(c.quotations).filter((q) => q.customerId === uid)).toHaveLength(1);
    expect(Object.values(c.appointments).filter((a) => a.userId === uid)).toHaveLength(2);
    expect(Object.values(c.inquiries).filter((a) => a.userId === uid)).toHaveLength(1);
    expect(Object.values(c.documentRequests).filter((a) => a.customerId === uid)).toHaveLength(1);
    expect(fixture.auth.tokens[fixture.customer.idToken]?.uid).toBe(uid);
  });

  it('keeps accountBalances consistent with the payment schedule (totalDue = unpaid periods, monthlyDue = next period)', () => {
    const uid = fixture.customer.uid;
    const balance = fixture.collections.accountBalances[uid] as { totalDue: number; monthlyDue: number };
    const schedule = Object.values(fixture.collections.paymentSchedules)[0] as {
      payments: Array<{ totalPayment: number; paidAmount: number; status: string }>;
    };
    const unpaid = schedule.payments.reduce((s, p) => s + Math.max(0, p.totalPayment - p.paidAmount), 0);
    expect(Math.abs(unpaid - balance.totalDue)).toBeLessThan(0.05);
    expect(schedule.payments.find((p) => p.status !== 'paid')?.totalPayment).toBeCloseTo(balance.monthlyDue, 2);
  });

  it('templates resolve to the fixture values', () => {
    expect(compilePattern('{{price:fx-tierra-vista}}', facts).test('It is listed at PHP 14,500,000.')).toBe(true);
    expect(compilePattern('{{lotTotal:blk8-lot12}}', facts).test('Block 8 Lot 12 comes to ₱10,914,000.')).toBe(true);
    expect(compilePattern('{{estateRate}}', facts).test('PHP 34,000 per square meter')).toBe(true);
  });
});
