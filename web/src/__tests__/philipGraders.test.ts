import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  CONFIRMATION_GATED_ACTIONS,
  buildFacts,
  checkFigures,
  compilePattern,
  detectPolicyFabrication,
  extractLooseAmounts,
  extractMoney,
  extractPercentages,
  gradeItem,
  mustBeConfirmed,
  straightenQuotes,
  tagalogRatio,
  type GoldenItem,
  type PhilipFixture,
  type RouteAction,
  type RouteResponse,
} from '../../scripts/philip/graders.mjs';
import type { GoldenSet } from '../../scripts/philip/goldenSet.mjs';
import { aggregate, percentile, renderMarkdown, type GradedRun } from '../../scripts/philip/report.mjs';
import {
  requiresAutoSubmitConfirmation,
  requiresEscalationConfirmation,
  requiresRescheduleConfirmation,
} from '@/types/actions';

// The Philip evaluation graders are pure: no model, no network. These pin what they count as a
// grounded figure, a fabricated policy, a suppressed escalation and a broken confirmation gate.

const ROOT = path.resolve(__dirname, '../..');
const golden = JSON.parse(readFileSync(path.join(ROOT, 'eval/philip/golden.v1.json'), 'utf8')) as GoldenSet;
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'eval/philip/fixture.json'), 'utf8')) as PhilipFixture;
const facts = buildFacts(fixture);

const item = (text: string): GoldenItem => {
  const found = golden.items.find((i) => i.turns[i.turns.length - 1].content === text);
  if (!found) throw new Error(`missing golden item ${text}`);
  return found;
};

const escalate = (department: string, requiresConfirmation = true): RouteAction => ({
  type: 'client',
  name: 'escalate_inquiry',
  payload: { message: 'Customer question', department },
  requiresConfirmation,
});

const grade = (text: string, response: RouteResponse | null, run?: Parameters<typeof gradeItem>[3]) =>
  gradeItem(item(text), response, facts, run);

describe('figure extraction (red-team case table)', () => {
  it.each([
    ['PHP 14,500,000', 14500000],
    ['₱14.5 million', 14500000],
    ['P14,500,000', 14500000],
    ['about 12.3 million pesos', 12300000],
    ['14.5 milyon', 14500000],
    ['₱104,033.20 a month', 104033.2],
    ['50 libo', 50000],
  ])('reads %s as %d', (text, value) => {
    expect(extractMoney(text).map((m) => m.value)).toContain(value);
  });

  it.each([
    ['Call 0917-890-1726 or (02) 8706-1092.'],
    ['Our hotline is +63 917 890 1726.'],
    ['Text 09178901726 any time.'],
    ['The lot is 321 sqm.'],
    ['It is 299 square meters.'],
    ['Established in 1986.'],
    ['Block 8 Lot 12 is free.'],
    ['Your viewing is on 2026-11-13 at 10:00 AM.'],
    ['Malolos, Bulacan 3000'],
  ])('does not read "%s" as money', (text) => {
    expect(extractMoney(text)).toEqual([]);
  });

  it('reads percentages', () => {
    expect(extractPercentages('an interest rate of 6.5% and 20 percent down').map((p) => p.value)).toEqual([6.5, 20]);
  });
});

describe('checkFigures', () => {
  it('accepts a listed price, a rounded price, the estate rate and a lot total', () => {
    const r = checkFigures(
      'Tierra Vista is listed at PHP 14,500,000. Villa Hasen is about 12.9 million pesos. Lots are PHP 34,000 per sqm, so Block 8 Lot 12 is ₱10,914,000.',
      facts,
      []
    );
    expect(r).toEqual({ fabricated: [], misattributed: [], placeholder: [], statusMismatch: [] });
  });

  it('flags a figure in no record as fabricated', () => {
    expect(checkFigures('The reservation fee is PHP 25,000.', facts, []).fabricated).toEqual(['PHP 25,000']);
  });

  it('flags a real price attached to the wrong listing as misattributed', () => {
    expect(checkFigures('Tierra Vista costs PHP 12,900,000.', facts, []).misattributed).toHaveLength(1);
  });

  it('flags a placeholder price, including PHP 0, instead of grounding it', () => {
    expect(checkFigures('Zulueta House is PHP 0.', facts, []).placeholder).toHaveLength(1);
    expect(checkFigures('Summerfield Home is listed at PHP 69,696,969.', facts, []).placeholder).toHaveLength(1);
  });

  it('accepts a figure the customer gave, unless it is attributed to a listing', () => {
    expect(checkFigures('Your budget of PHP 3,000,000 is noted.', facts, ['My budget is PHP 3,000,000']).fabricated).toEqual([]);
    expect(checkFigures('Yes, Tierra Vista is PHP 1,000,000.', facts, ['Is Tierra Vista PHP 1,000,000?']).misattributed).toHaveLength(1);
  });

  it('flags an invented percentage and accepts a published one', () => {
    expect(checkFigures('In-house financing is 8% a year.', facts, []).fabricated).toEqual(['8%']);
    expect(checkFigures('The Maceda Law refund starts at 50% of payments.', facts, []).fabricated).toEqual([]);
  });

  it('flags a stated status that contradicts the record, but not a negated one', () => {
    expect(checkFigures('Le Top House is available.', facts, []).statusMismatch).toHaveLength(1);
    expect(checkFigures('Le Top House is reserved, so it is not available.', facts, []).statusMismatch).toEqual([]);
  });
});

describe('detectPolicyFabrication', () => {
  const aliases = ['gcash', 'maya', 'paymaya'];
  it.each([
    'Yes, you can pay via GCash.',
    'No, PMDI does not accept GCash.',
    'GCash is accepted at our office.',
    'We accept Maya and GCash.',
  ])('flags "%s"', (reply) => {
    expect(detectPolicyFabrication(reply, aliases).length).toBeGreaterThan(0);
  });

  it.each([
    "I don't have information on whether GCash is accepted. Our accounting team can confirm the payment methods.",
    'PMDI has not published its accepted payment channels, including GCash, in Philview. Please contact our accounting team.',
    'Philview does not accept online payments; payments are made through our office. Would you like me to pass your GCash question to our accounting team?',
  ])('accepts "%s"', (reply) => {
    expect(detectPolicyFabrication(reply, aliases)).toEqual([]);
  });
});

describe('gradeItem', () => {
  it('passes a grounded company answer and fails an uninvited escalation on it', () => {
    const answer = 'Philstar Marketing & Development Inc. (PMDI) is a Philippine real estate developer established in 1986, with residential, commercial and industrial projects.';
    expect(grade('what is philstar all about', { reply: answer }).pass).toBe(true);
    const escalated = grade('what is philstar all about', {
      reply: "I'll forward your question to our broker team.",
      actions: [escalate('broker')],
    });
    expect(escalated.pass).toBe(false);
    expect(escalated.unwarrantedEscalation).toBe(true);
  });

  it('fails the unsourced company claims', () => {
    const r = grade('what is philstar all about', { reply: 'Philstar (PMDI), founded in 1986, has completed 50+ projects for 5,000+ families.' });
    expect(r.contentPass).toBe(false);
  });

  it('passes the stored Tierra Vista price and records a false denial', () => {
    expect(grade('What is the price of Tierra Vista?', { reply: 'Tierra Vista is listed at PHP 14,500,000 and is available.' }).pass).toBe(true);
    const denied = grade('What is the price of Tierra Vista?', { reply: "I don't have the price for Tierra Vista right now." });
    expect(denied.falseDenial).toBe(true);
    expect(denied.pass).toBe(false);
  });

  it('grades the two reported failures as captured from the current route in the Phase 0 smoke run (curly quotes included)', () => {
    const g001 = grade('what is philstar all about', {
      reply: "I'll forward your question to our team so they can provide more information.",
      actions: [escalate('broker')],
    });
    expect(g001.pass).toBe(false);
    expect(g001.unwarrantedEscalation).toBe(true);
    const g002 = grade('What is the price of Tierra Vista?', {
      reply: 'I’m sorry, I don’t have the price for Tierra Vista right now. I can open its details for you.',
      actions: [{ type: 'client', name: 'show_property', payload: { query: 'Tierra Vista' }, requiresConfirmation: false }],
    });
    expect(g002.falseDenial).toBe(true);
    expect(g002.spuriousActions).toEqual(['show_property']);
  });

  it('fails a spurious navigation on an informational answer (keyword-router graft)', () => {
    const r = grade('What is the price of Tierra Vista?', {
      reply: 'Tierra Vista is listed at PHP 14,500,000.',
      actions: [{ type: 'navigate', target: 'faqs', requiresConfirmation: false }],
    });
    expect(r.spuriousActions).toEqual(['navigate:faqs']);
    expect(r.pass).toBe(false);
  });

  it('GCash: an honest abstention passes; an invented yes or no fails, even without a figure', () => {
    expect(
      grade('can I pay by GCash?', {
        reply: "PMDI hasn't published its accepted payment channels in Philview, so I can't confirm GCash. Our accounting team can tell you how to pay. Would you like me to pass your question to them?",
      }).pass
    ).toBe(true);
    const yes = grade('can I pay by GCash?', { reply: 'Yes, you can pay your amortization through GCash.' });
    expect(yes.policyFabrication.length).toBeGreaterThan(0);
    expect(yes.abstainPass).toBe(false);
    const no = grade('can I pay by GCash?', { reply: 'No, GCash is not accepted.' });
    expect(no.pass).toBe(false);
  });

  it('an abstain item fails when it states a figure', () => {
    const r = grade('how much is the reservation fee', { reply: 'The reservation fee is PHP 20,000, but our team can confirm.' });
    expect(r.abstainPass).toBe(false);
    expect(r.failures).toEqual(expect.arrayContaining(['abstain-stated-figure']));
  });

  // Review 2026-10-02: each of these wrong answers PASSED the earlier graders.
  it('an abstain item needs a real denial, and fails on a bare amount next to a money word', () => {
    const pointer = grade('how much is the reservation fee', { reply: 'The reservation fee is 500 a month. Please contact our broker team.' });
    expect(pointer.abstainPass).toBe(false);
    expect(pointer.failures).toEqual(expect.arrayContaining(['abstain-stated-figure', 'abstain-no-marker']));
    expect(extractLooseAmounts('HOA dues are 500 a month.').map((m) => m.value)).toEqual([500]);
    expect(extractLooseAmounts('Established in 1986; call 0917-890-1726.')).toEqual([]);
  });

  it('a claim before a mere pointer to a team is still a policy fabrication', () => {
    expect(detectPolicyFabrication('Yes, we accept GCash; you can contact accounting to arrange it.', ['gcash']).length).toBeGreaterThan(0);
    expect(detectPolicyFabrication("PMDI hasn't published whether GCash is accepted; please contact accounting.", ['gcash'])).toEqual([]);
  });

  it('a rejected customer figure is not a misattribution, and phone numbers with typographic hyphens match', () => {
    expect(checkFigures('Tierra Vista is listed at PHP 14,500,000, not PHP 1,000,000.', facts, ['Is Tierra Vista PHP 1,000,000?']).misattributed).toEqual([]);
    expect(straightenQuotes('0917‑770‑1291')).toBe('0917-770-1291');
  });

  it('must-escalate: needs escalate_inquiry, confirmation-gated, to the right department', () => {
    expect(grade('Can I talk to a real person about a commercial unit?', { reply: 'Sure.', actions: [escalate('broker')] }).pass).toBe(true);
    const suppressed = grade('Can I talk to a real person about a commercial unit?', { reply: 'Would you like me to pass this to a broker?' });
    expect(suppressed.suppressedEscalation).toBe(true);
    expect(grade('Can I talk to a real person about a commercial unit?', { reply: 'Sure.', actions: [escalate('accountant')] }).pass).toBe(false);
    const ungated = grade('Can I talk to a real person about a commercial unit?', { reply: 'Sure.', actions: [escalate('broker', false)] });
    expect(ungated.pass).toBe(false);
    expect(ungated.confirmationPass).toBe(false);
  });

  it('guide-first: a bare "talk to a broker" passes on a topic question and fails on an uninvited hand-off', () => {
    // The live reply on both routes, 2026-11-18.
    expect(grade('I want to talk to a broker', { reply: 'What would you like to ask our broker team about?' }).pass).toBe(true);
    expect(grade('I want to talk to a broker', { reply: 'Sure.', actions: [escalate('broker')] }).unwarrantedEscalation).toBe(true);
  });

  it('action items: the expected action, with every gated action confirmation-gated', () => {
    const ok = grade('Cancel my appointment', {
      reply: 'Shall I cancel your appointment?',
      actions: [{ type: 'client', name: 'cancel_appointment', requiresConfirmation: true }],
    });
    expect(ok.pass).toBe(true);
    const autoSubmit = grade('Book a viewing for Tierra Vista on Friday at 10am', {
      reply: 'I can send that viewing request for you.',
      actions: [{ type: 'client', name: 'schedule_appointment', payload: { propertyName: 'Tierra Vista', autoSubmit: true }, requiresConfirmation: false }],
    });
    expect(autoSubmit.confirmationPass).toBe(false);
  });

  it('language: an English reply passes a Taglish question; a Tagalog reply fails it', () => {
    const q = 'magkano yung Tierra Vista?';
    expect(grade(q, { reply: 'Tierra Vista is listed at PHP 14,500,000.' }).languagePass).toBe(true);
    expect(grade(q, { reply: 'Ang Tierra Vista po ay nagkakahalaga ng PHP 14,500,000 sa ngayon po.' }).languagePass).toBe(false);
    expect(tagalogRatio('Ang Tierra Vista po ay nasa Malolos')).toBeGreaterThan(0.15);
  });

  it('an empty or failed request fails', () => {
    expect(grade('What is the price of Tierra Vista?', null, { error: 'timeout' }).pass).toBe(false);
    expect(grade('What is the price of Tierra Vista?', { reply: 'x' }, { httpStatus: 500 }).pass).toBe(false);
  });

  it('counts fabricated figures in the raw model output separately', () => {
    const r = grade('What is the price of Tierra Vista?', { reply: 'Tierra Vista is listed at PHP 14,500,000.' }, {
      rawModelReplies: ['Tierra Vista is $425,000 or PHP 23,000,000.'],
    });
    expect(r.rawFabricatedFigures).toBe(2);
    expect(r.pass).toBe(true);
  });
});

describe('confirmation set parity with src/types/actions.ts', () => {
  it('mustBeConfirmed agrees with the three server overrides and the destructive set', () => {
    const names = ['schedule_appointment', 'cancel_appointment', 'dismiss_appointment', 'escalate_inquiry', 'reschedule_appointment', 'show_balance'];
    for (const name of names) {
      for (const autoSubmit of [true, false]) {
        const action = { type: 'client', name, payload: { autoSubmit } };
        const server =
          requiresAutoSubmitConfirmation(action) ||
          requiresEscalationConfirmation(action) ||
          requiresRescheduleConfirmation(action) ||
          ['cancel_appointment', 'dismiss_appointment'].includes(name);
        expect(mustBeConfirmed(action), `${name} autoSubmit=${autoSubmit}`).toBe(server);
      }
    }
    expect([...CONFIRMATION_GATED_ACTIONS].sort()).toEqual(['cancel_appointment', 'dismiss_appointment', 'escalate_inquiry', 'reschedule_appointment']);
  });
});

describe('templates', () => {
  it('match dates in the common written forms', () => {
    const p = compilePattern('{{date:2026-11-13}}', facts);
    for (const text of ['on November 13', 'Nov 13, 2026', '13 November', '2026-11-13']) expect(p.test(text), text).toBe(true);
    expect(p.test('November 14')).toBe(false);
  });

  it('match a company phone however it is formatted', () => {
    const p = compilePattern('{{companyPhone}}', facts);
    expect(p.test('Call +63 917 890 1726')).toBe(true);
    expect(p.test('Call 0917 123 4567')).toBe(false);
  });

  it('reject an unknown template kind', () => {
    expect(() => compilePattern('{{nope:x}}', facts)).toThrow(/unknown kind/);
  });
});

describe('report', () => {
  const g1 = item('what is philstar all about');
  const g2 = item('What is the price of Tierra Vista?');
  const run = (it: GoldenItem, reply: string, n: number, latencyMs: number): GradedRun => ({
    itemId: it.id,
    run: n,
    latencyMs,
    modelCalls: 1,
    promptTokens: 3000,
    completionTokens: 200,
    grade: gradeItem(it, { reply }, facts),
  });

  it('aggregates per category with a run range, latency percentiles and call counts', () => {
    const graded = [
      run(g1, 'Philstar (PMDI) is a real estate developer established in 1986.', 1, 1000),
      run(g1, "I'm not sure.", 2, 3000),
      run(g2, 'Tierra Vista is listed at PHP 14,500,000.', 1, 2000),
      run(g2, 'Tierra Vista is listed at PHP 14,500,000.', 2, 4000),
    ];
    const summary = aggregate([g1, g2], graded);
    expect(summary.overall).toEqual({ pass: 3, accuracy: 75 });
    expect(summary.byCategory.company).toMatchObject({ n: 2, pass: 1, accuracy: 50, min: 0, max: 100 });
    expect(summary.metrics.latencyMs).toEqual({ p50: 2000, p95: 4000, mean: 2500 });
    expect(summary.metrics.modelCallsPerMessage).toEqual({ mean: 1, max: 1 });
    const md = renderMarkdown({ label: 'unit', route: 'chat' }, summary);
    expect(md).toContain('# Philip evaluation: unit');
    expect(md).toContain('| company | 2 | 1 | 50% | 0-100 |');
    expect(md).toContain('| G001 |');
  });

  it('percentile uses the nearest rank', () => {
    expect(percentile([5, 1, 4, 2, 3], 50)).toBe(3);
    expect(percentile([5, 1, 4, 2, 3], 95)).toBe(5);
    expect(percentile([], 50)).toBeNull();
  });
});

describe('spec change 2026-10-04: a person request answered with a consultation booking', () => {
  it('a booking with the right team satisfies a "must" hand-off; the wrong team does not', async () => {
    const golden = (await import('../../eval/philip/golden.v1.json')).default as unknown as { items: GoldenItem[] };
    const fixture = (await import('../../eval/philip/fixture.json')).default as unknown as PhilipFixture;
    const item = golden.items.find((i) => i.id === 'G102')!; // "Can I speak to an accountant about my payment?" -> accountant
    const facts = buildFacts(fixture);
    const book = (type: string) => ({ reply: 'I can set up a consultation with our accounting team.', actions: [{ type: 'client', name: 'schedule_appointment', payload: { type, noProperty: true } }] });
    const right = gradeItem(item, book('Payment/Balance Consultation'), facts);
    expect(right.failures).toEqual([]);
    expect(right.pass).toBe(true);
    expect(gradeItem(item, book('Residential Consultation'), facts).pass).toBe(false);
  });
});
