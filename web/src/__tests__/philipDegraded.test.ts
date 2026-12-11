import { describe, it, expect } from 'vitest';
import { composeDegradedAnswer } from '@/lib/philip/degraded';
import { fixtureContext } from './helpers/fakePhilipData';

const ROUTER = { reply: 'I can help with listings, appointments and your balance.', actions: [] };

async function degraded(message: string) {
  const ctx = await fixtureContext(message);
  return { ctx, answer: composeDegradedAnswer({ ctx, message, router: ROUTER }) };
}

describe('SQ-08: general product questions remain grounded when the model fails', () => {
  it.each(['what do you sell', 'What do you offer?', 'what products do you sell'])('%s describes the published portfolio without an action', async (message) => {
    const { answer } = await degraded(message);
    expect(answer.reply).toMatch(/residential/i);
    expect(answer.reply).toMatch(/commercial/i);
    expect(answer.reply).toMatch(/industrial/i);
    expect(answer.actions).toEqual([]);
  });

  it('a question about another seller is not answered as PMDI', async () => {
    const { answer } = await degraded('what does another company sell');
    expect(answer.source).not.toBe('company-card');
  });
});

describe('the degraded answer (no model): Q78, 2026-10-05', () => {
  it('"Is my data safe?" gets the privacy passage, not the flood one', async () => {
    const { ctx, answer } = await degraded('Is my data safe?');
    expect(ctx.retrieval.top?.id).not.toContain('hazards');
    expect(answer.reply).not.toMatch(/flood/i);
  });

  it('a statement (the answer to a triage question) gets no passage: "since last week, 5,000 pesos"', async () => {
    const { answer } = await degraded('since last week, 5,000 pesos');
    expect(answer.source).toBe('router-text');
    expect(answer.reply).not.toMatch(/1986|portfolio/);
  });

  it('a question and an ask for information still get the confident passage', async () => {
    expect((await degraded('Is the estate flood-free?')).answer.source).toBe('passage');
    expect((await degraded('tell me about viewing in AR')).answer.source).toBe('passage');
  });
});

describe('a feature question beats the router\'s bare browse action (2026-10-29 eval, G075)', () => {
  const BROWSE = {
    reply: 'I can open the properties list.',
    actions: [{ type: 'client' as const, name: 'filter_properties', payload: {}, description: 'open properties to browse listings', requiresConfirmation: false }],
  };

  it('"Can I search for a property using a photo?" gets the image-search passage, no action', async () => {
    const message = 'Can I search for a property using a photo?';
    const ctx = await fixtureContext(message);
    const answer = composeDegradedAnswer({ ctx, message, router: BROWSE });
    expect(ctx.retrieval.top?.id).toBe('platform:image-search');
    expect(answer.source).toBe('passage');
    expect(answer.actions).toEqual([]);
    expect(answer.reply).toMatch(/photo|image|picture/i);
  });

  it('a browse command still opens the list', async () => {
    const message = 'Show me the properties';
    const ctx = await fixtureContext(message);
    expect(composeDegradedAnswer({ ctx, message, router: BROWSE }).source).toBe('router-action');
  });
});
