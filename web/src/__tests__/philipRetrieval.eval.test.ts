import { describe, it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import golden from '../../eval/philip/golden.v1.json';
import { buildCorpus } from '@/lib/philip/corpus';
import { isQuestion } from '@/lib/philip/intents';
import { buildRetrievalQuery, createBm25Index, isFollowUp, retrievePassages, scorePassages } from '@/lib/philip/retrieve';
import { stem, tokenize, tokenizeQuery } from '@/lib/philip/text';
import { messageNeedsKnowledge } from '@/lib/knowledgeBase';
import { makePassage } from './helpers/fakePhilipPassages';

type Turn = { role: 'user' | 'assistant'; content: string };
type Item = { id: string; split: string; category: string; turns: Turn[]; expect: { relevantPassageIds?: string[] } };

const ITEMS = (golden as unknown as { items: Item[] }).items;
const IDS = new Set(buildCorpus().map((p) => p.id));
/** One provisional Phase 0 label names a law entry by a different prefix. */
const mapLabel = (label: string) => (label === 'law:subdivision-protections' ? 'faq:law-subdivision-protections' : label);

const top = (message: string, history: Turn[] = [], k = 4) =>
  retrievePassages(buildRetrievalQuery(message, history), { isQuestion: isQuestion(message) }).passages.slice(0, k).map((p) => p.passage.id);

describe('text: tokenizer, stemmer, Taglish lexicon', () => {
  it('strips diacritics and punctuation, splits letter/digit boundaries, drops stop words', () => {
    expect(tokenize('Ano po ang PD957?')).toEqual(['pd', '957']);
    expect(tokenize('Señor\'s requirements')).toEqual(['senor', 'requirement']);
    expect(stem('inquiries')).toBe('inquiry');
    expect(stem('payments')).toBe('payment');
    expect(stem('booking')).toBe('book');
  });

  it('expands Taglish into English while keeping the original word', () => {
    const tokens = tokenizeQuery('magkano yung lote?');
    expect(tokens).toContain('magkano');
    expect(tokens).toContain('price');
    expect(tokens).toContain('lot');
  });
});

describe('BM25 ranking', () => {
  it('ranks by title/alias/body weight and IDF on a toy corpus', () => {
    const index = createBm25Index([
      makePassage('a', 'Office hours', 'Monday to Friday.', ['schedule']),
      makePassage('b', 'Reservation fee', 'Not published.', ['reserve']),
      makePassage('c', 'Something else', 'The office is in Ortigas. Hours vary.', []),
    ]);
    const ranked = scorePassages(buildRetrievalQuery('what are your office hours'), index);
    expect(ranked[0].passage.id).toBe('a');
    expect(ranked[1].passage.id).toBe('c');
    expect(ranked[2].score).toBe(0);
  });

  it('answers English, Filipino and Taglish phrasings of the same question from the same passage', () => {
    expect(top('can I pay by GCash?')[0]).toBe('not-published:payment-channels');
    expect(top('pwede ba magbayad gamit ang gcash?')[0]).toBe('not-published:payment-channels');
    expect(top('saan ang opisina niyo')).toContain('company:offices');
    expect(top('magkano ang lot sa Malolos Heights?')[0]).toBe('estate:lot-pricing');
    expect(top('paano bumili ng bahay')).toContain('process:purchase-steps');
    expect(top('ano ang oras ng opisina niyo?')[0]).toBe('faq:business-hours');
    expect(top('how much is the reservation fee')[0]).toBe('not-published:reservation-fee');
    expect(top('magkano ang hoa dues')[0]).toBe('not-published:hoa-dues');
  });

  it('a short or referring follow-up borrows the previous turns (no server state)', () => {
    const history: Turn[] = [
      { role: 'user', content: 'What documents do I need?' },
      { role: 'assistant', content: 'The standard requirements are a birth certificate, 2x2 pictures and a cedula.' },
    ];
    expect(isFollowUp('what about self-employed?')).toBe(true);
    expect(top('what about self-employed?', history)[0]).toBe('faq:buyer-requirements');
    expect(isFollowUp('What documents do I need to buy a house in Malolos Heights Estate as an OFW?')).toBe(false);
  });

  it('always returns the top passages (no relevance gate) and widens K when unsure', () => {
    const unsure = retrievePassages(buildRetrievalQuery('tell me something about the place'), { isQuestion: true });
    expect(unsure.confident).toBe(false);
    expect(unsure.k).toBe(8);
    const sure = retrievePassages(buildRetrievalQuery('How much are the HOA dues?'), { isQuestion: true });
    expect(sure.confident).toBe(true);
    expect(sure.k).toBe(4);
    const named = retrievePassages(buildRetrievalQuery('tell me something about it'), { isQuestion: true, focusResolved: true });
    expect(named.k).toBe(4);
  });
});

describe('retrieval evaluation over the golden development split (Layer 1, no network)', () => {
  const dev = ITEMS.filter((item) => item.split === 'dev');
  const labelled = dev
    .map((item) => ({ item, labels: (item.expect.relevantPassageIds ?? []).map(mapLabel).filter((l) => IDS.has(l)) }))
    .filter((entry) => entry.labels.length > 0);

  const recallAt = (k: number, pick: (item: Item) => string[]) => {
    let hits = 0;
    for (const { item, labels } of labelled) if (labels.some((l) => pick(item).slice(0, k).includes(l))) hits += 1;
    return hits / labelled.length;
  };
  const bm25 = (item: Item) => {
    const message = item.turns[item.turns.length - 1].content;
    return top(message, item.turns.slice(0, -1), 10);
  };

  it('every label the golden set uses exists in the corpus (bar the one mapped prefix)', () => {
    const unknown = dev.flatMap((item) => (item.expect.relevantPassageIds ?? []).map(mapLabel)).filter((l) => !IDS.has(l));
    expect(unknown).toEqual([]);
    expect(labelled.length).toBeGreaterThanOrEqual(45);
  });

  it('BM25 Recall@4 >= 0.90 (the plan floor); the old keyword gate is reported as the baseline arm', () => {
    const bm25Recall = recallAt(4, bm25);
    const mrr =
      labelled.reduce((sum, { item, labels }) => {
        const ranked = bm25(item);
        const rank = ranked.findIndex((id) => labels.includes(id));
        return sum + (rank >= 0 ? 1 / (rank + 1) : 0);
      }, 0) / labelled.length;
    // Baseline arm: today's gate injected the whole FAQ block or nothing; "recall" = the block was injected.
    const gateRecall = labelled.filter(({ item }) => messageNeedsKnowledge(item.turns[item.turns.length - 1].content)).length / labelled.length;
    expect(bm25Recall).toBeGreaterThanOrEqual(0.9);
    expect(bm25Recall).toBeGreaterThan(gateRecall);

    const taglish = labelled.filter(({ item }) => item.category === 'taglish');
    const taglishRecall = taglish.filter(({ item, labels }) => labels.some((l) => bm25(item).slice(0, 4).includes(l))).length / Math.max(1, taglish.length);
    expect(taglishRecall).toBeGreaterThanOrEqual(0.8);

    if (process.env.PHILIP_EVAL_WRITE === '1') {
      const dir = join(process.cwd(), 'eval/philip/results');
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'retrieval-dev.md'),
        `# Retrieval, development split\n\n| arm | Recall@4 | MRR@10 |\n|---|---|---|\n| keyword gate (messageNeedsKnowledge, whole block) | ${gateRecall.toFixed(2)} | n/a |\n| BM25 | ${bm25Recall.toFixed(2)} | ${mrr.toFixed(2)} |\n\nTaglish Recall@4: ${taglishRecall.toFixed(2)} (${taglish.length} items). Labelled items: ${labelled.length}.\n`
      );
    }
  });
});
