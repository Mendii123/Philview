import { describe, expect, it } from 'vitest';
import {
  FAQ_ITEMS,
  LEGAL_INFO_NOTE,
  buildKnowledgeChatContext,
  findFaqAnswer,
  messageNeedsKnowledge,
} from '@/lib/knowledgeBase';

describe('messageNeedsKnowledge (LLM-path detector)', () => {
  it('fires for requirement/document questions', () => {
    expect(messageNeedsKnowledge('What documents do I need to buy a lot?')).toBe(true);
    expect(messageNeedsKnowledge('what are the requirements for buyers')).toBe(true);
  });

  it('fires for process and financing questions', () => {
    expect(messageNeedsKnowledge('How does the buying process work?')).toBe(true);
    expect(messageNeedsKnowledge('do you offer financing?')).toBe(true);
  });

  it('stays quiet for unrelated small talk', () => {
    expect(messageNeedsKnowledge('hello there')).toBe(false);
    expect(messageNeedsKnowledge('thanks, that helped')).toBe(false);
  });
});

describe('findFaqAnswer (fallback-router matcher)', () => {
  it('returns the official buyer-requirements answer for document questions', () => {
    const answer = findFaqAnswer('What are the requirements for buying a property?');
    expect(answer).toContain('Birth Certificate');
    expect(answer).toContain('Income Tax Return');
  });

  it('returns the financing answer for payment-plan questions', () => {
    const answer = findFaqAnswer('Does PMDI offer payment plans?');
    expect(answer).toContain('financing options');
  });

  it('matches whole words only — "please" must not trigger the leasing FAQ', () => {
    expect(findFaqAnswer('please help me')).toBeNull();
    expect(findFaqAnswer('my current plan')).toBeNull();
  });

  it('does not hijack actionable requests', () => {
    expect(findFaqAnswer('cancel my appointment')).toBeNull();
    expect(findFaqAnswer('show me available properties')).toBeNull();
    expect(findFaqAnswer('show my balance')).toBeNull();
  });
});

describe('buildKnowledgeChatContext (prompt injection block)', () => {
  it('contains the FAQ facts Philip previously could not answer', () => {
    const context = buildKnowledgeChatContext();
    expect(context).toContain('Monday to Friday, 8:00 AM to 5:00 PM');
    expect(context).toContain('Birth Certificate');
    expect(context).toContain('Raffles Corporate Center');
  });

  it("contains the buyer's guide steps", () => {
    const context = buildKnowledgeChatContext();
    expect(context).toContain('Consult with experts');
  });

  it('opens with the authority framing the prompt rules reference', () => {
    expect(buildKnowledgeChatContext()).toContain('Company knowledge base');
  });
});

describe('buyer-rights entries under Philippine law (Bench, 2026-10-01)', () => {
  const law = FAQ_ITEMS.filter((item) => item.id.startsWith('law-') && item.id !== 'law-data-privacy');

  it('exist, and each opens with the not-legal-advice, not-PMDI-policy note', () => {
    expect(law.map((item) => item.id)).toEqual([
      'law-missed-installments',
      'law-pay-in-advance',
      'law-subdivision-protections',
      'law-title-delivery',
      'law-taxes-fees',
      'law-complaints',
    ]);
    expect(LEGAL_INFO_NOTE).toContain('not legal advice');
    expect(LEGAL_INFO_NOTE).toContain("not PMDI's own policy");
    for (const item of law) {
      expect(item.answer[0], item.id).toEqual({ type: 'p', text: LEGAL_INFO_NOTE });
    }
  });

  it('cite the statute each summary comes from', () => {
    const cites: Record<string, RegExp> = {
      'law-missed-installments': /Republic Act No\. 6552[\s\S]*Section 3[\s\S]*Section 4[\s\S]*Section 5/,
      'law-pay-in-advance': /Section 6 of Republic Act No\. 6552/,
      'law-subdivision-protections': /Presidential Decree No\. 957[\s\S]*Section 23/,
      'law-title-delivery': /Section 25 of Presidential Decree No\. 957/,
      'law-complaints': /Republic Act No\. 11201/,
    };
    for (const [id, pattern] of Object.entries(cites)) {
      expect(findFaqAnswerById(id), id).toMatch(pattern);
    }
  });

  it('keep the figures the statute states (RA 6552 s.3), and invent no tax rate', () => {
    const maceda = findFaqAnswerById('law-missed-installments');
    for (const figure of ['one month for every year', '50%', '5% more for every year after five years', 'up to 90%', '60 days', '30 days']) {
      expect(maceda).toContain(figure);
    }
    expect(findFaqAnswerById('law-taxes-fees')).not.toMatch(/\d+(\.\d+)?\s*%/);
  });

  it('are reached by the fallback routers, without taking over the older FAQs', () => {
    expect(findFaqAnswer('what does the maceda law say')).toContain('Republic Act No. 6552');
    expect(findFaqAnswer('when do I get the land title')).toContain('Section 25');
    expect(findFaqAnswer('I want to file a complaint with DHSUD')).toContain('11201');
    // Control: the original buyer-requirements answer still wins its own question.
    expect(findFaqAnswer('What are the requirements for buying a property?')).toContain('Birth Certificate');
  });

  it("tells Philip to present them as law, not PMDI policy", () => {
    expect(buildKnowledgeChatContext()).toContain('summarise the law, not PMDI policy');
  });
});

function findFaqAnswerById(id: string): string {
  const item = FAQ_ITEMS.find((entry) => entry.id === id);
  if (!item) throw new Error(`no FAQ ${id}`);
  return item.answer
    .map((block) => (block.type === 'p' ? block.text : block.items.map((i) => `${i.label ?? ''} ${i.text}`).join(' ')))
    .join(' ');
}
