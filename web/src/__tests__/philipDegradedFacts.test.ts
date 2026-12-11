import { describe, it, expect } from 'vitest';
import { composeDegradedAnswer } from '@/lib/philip/degraded';
import { asksOwnRecord } from '@/lib/philip/degradedFacts';
import { fixtureContext, verified } from './helpers/fakePhilipData';

// The fixture clock: without it the "next appointment" (2026-11-13) goes past on the real date.
const FIXTURE_NOW = new Date('2026-10-02T03:00:00Z');
const ROUTER = { reply: 'I can help with that.', actions: [{ type: 'client' as const, name: 'filter_properties' }] };

async function degraded(message: string, signedIn = false) {
  const ctx = await fixtureContext(message, signedIn ? { identity: verified() } : {});
  return composeDegradedAnswer({ ctx, message, router: ROUTER, now: FIXTURE_NOW });
}

describe('basic mode answers from the records (2026-10-06, HF credits out)', () => {
  it("a named listing's details: specs with the caveat, features, nearby places", async () => {
    expect((await degraded('how many bedrooms does Villa Hasen have?')).reply).toMatch(/Specs \(as listed, not yet confirmed by PMDI\): 3 bedrooms/);
    expect((await degraded('Is there a school near Tierra Vista?')).reply).toMatch(/Nearby: .*School/);
  });

  it('the catalogue: cheapest, how many, available, with no spurious action', async () => {
    const cheapest = await degraded("what's the cheapest house?");
    expect(cheapest.source).toBe('catalogue');
    expect(cheapest.reply).toMatch(/lowest published price .* Malolos Home II/);
    expect(cheapest.actions).toEqual([]);
    expect((await degraded('How many properties do you have listed?')).reply).toMatch(/There are 7 listings/);
  });

  it('a bare "do you have properties" lists them; one with a condition does not', async () => {
    expect((await degraded('Do you have properties?')).source).toBe('catalogue');
    expect((await degraded('Do you have properties for lease?')).source).not.toBe('catalogue');
    expect((await degraded('What documents do I need to buy a house?')).source).not.toBe('catalogue');
  });

  it('lots: a named lot, a missing lot, the biggest, the general list', async () => {
    expect((await degraded('Is Block 19 Lot 3 still available?')).reply).toMatch(/Block 19 Lot 3 is a 219 sqm bare lot, reserved/);
    expect((await degraded('How much is Block 8 Lot 1?')).reply).toMatch(/not one of the estate lots on Philview; Block 8 has Lot/);
    expect((await degraded('What is the biggest lot available?')).reply).toMatch(/Block 8 Lot 12/);
    expect((await degraded('Which lots are available?')).reply).toMatch(/Available bare lots:\n- Block/);
  });

  it("the customer's own records, only for a verified customer and a question about their own record", async () => {
    const balance = await degraded('what is my balance?', true);
    expect(balance.source).toBe('account');
    expect(balance.reply).toMatch(/Total Due \(still owed\) is PHP [\d,]+/);
    expect((await degraded('When is my next appointment?', true)).reply).toMatch(/next appointment is on 2026-11-13/);
    expect((await degraded('what is my balance?', false)).source).not.toBe('account');
  });

  it('real-data QA 2026-10-06: a condition, a "can I" lot question, a command about my own record', async () => {
    expect((await degraded('Do you have commercial properties for sale?')).source).not.toBe('catalogue');
    expect((await degraded('Can I buy just a lot without a house?')).source).not.toBe('lots');
    const schedule = await composeDegradedAnswer({
      ctx: await fixtureContext('Show me my payment schedule', { identity: verified() }),
      message: 'Show me my payment schedule',
      router: { reply: 'Opening the appointment form.', actions: [{ type: 'client' as const, name: 'schedule_appointment' }] },
    });
    expect(schedule.source).toBe('account');
    expect(schedule.actions).toEqual([]);
    expect(asksOwnRecord('kailan ang susunod kong hulog')).toBe(true);
    expect(asksOwnRecord('How much do I still owe?')).toBe(true);
  });

  it('a process question is not an account question, even with "I" and a money word', () => {
    for (const q of ['Can I pay by GCash?', "what if I can't pay on time", 'What taxes do I have to pay when buying a property?', 'Can I pay off my balance early?']) {
      expect(asksOwnRecord(q), q).toBe(false);
    }
    for (const q of ['what is my balance?', 'Do I have a quotation?', 'When is my next appointment?', 'magkano ang balance ko']) {
      expect(asksOwnRecord(q), q).toBe(true);
    }
  });
});
