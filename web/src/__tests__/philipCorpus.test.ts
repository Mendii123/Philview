import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AUTHORITY_LABELS, PHILIP_CORPUS_VERSION, buildCorpus } from '@/lib/philip/corpus';
import { FAQ_ITEMS, LEGAL_INFO_NOTE } from '@/lib/knowledgeBase';
import { COMPANY_MISSION, COMPANY_STORY_PARAGRAPHS, COMPANY_VISION } from '@/lib/companyProfile';
import { PLATFORM_FEATURES } from '@/lib/platformFeatures';
import { PURCHASE_STEPS } from '@/lib/purchaseProgress';

const corpus = buildCorpus();
const byId = (id: string) => {
  const passage = corpus.find((p) => p.id === id);
  if (!passage) throw new Error(`no passage ${id}`);
  return passage;
};

describe('Philip corpus: what Philip may quote', () => {
  it('has unique ids, a stable pure-JS version hash, and is built from the site modules', () => {
    expect(new Set(corpus.map((p) => p.id)).size).toBe(corpus.length);
    expect(PHILIP_CORPUS_VERSION).toMatch(/^[0-9a-f]{8}$/);
    expect(corpus.length).toBeGreaterThan(60);
    // One passage per FAQ, every platform feature, the purchase steps.
    for (const item of FAQ_ITEMS) expect(byId(`faq:${item.id}`).title).toBe(item.question);
    expect(corpus.filter((p) => p.source.includes('PLATFORM_FEATURES')).length).toBe(PLATFORM_FEATURES.length);
    for (const step of PURCHASE_STEPS) expect(byId('process:purchase-steps').text).toContain(step.label);
  });

  it('quotes the About page story, vision and mission verbatim from the shared module', () => {
    const story = `${byId('company:story-1').text}\n${byId('company:story-2').text}`;
    for (const paragraph of COMPANY_STORY_PARAGRAPHS) expect(story).toContain(paragraph);
    expect(byId('company:vision').text).toBe(COMPANY_VISION);
    expect(byId('company:mission').text).toBe(COMPANY_MISSION);
    expect(byId('company:overview').text).toContain('1986');
    // and the About page renders the same strings (one source, Bench decision 3)
    const about = readFileSync(join(process.cwd(), 'src/components/AboutPage.tsx'), 'utf8');
    expect(about).toContain("from '@/lib/companyProfile'");
    expect(about).not.toContain('Gateway to the Northern Philippines');
  });

  it('never states the unsourced marketing claims (Bench decision 3)', () => {
    const all = corpus.map((p) => `${p.title}\n${p.text}`).join('\n');
    expect(all).not.toContain('50+');
    expect(all).not.toContain('5,000+');
    expect(all).not.toMatch(/Metro Manila and Bulacan/);
  });

  it('labels every law summary as law, keeping LEGAL_INFO_NOTE first, and every legal passage as DRAFT terms', () => {
    const law = corpus.filter((p) => p.authority === 'law-summary');
    expect(law.length).toBe(6);
    for (const passage of law) expect(passage.text.startsWith(LEGAL_INFO_NOTE)).toBe(true);
    const drafts = corpus.filter((p) => p.authority === 'terms-draft');
    expect(drafts.length).toBeGreaterThanOrEqual(10);
    for (const passage of drafts) expect(passage.text).toMatch(/^Philview's draft (Terms and Conditions|Privacy Policy) \(v[\d.]+, pending review by PMDI\) says:/);
    expect(AUTHORITY_LABELS['terms-draft']).toContain('DRAFT');
  });

  it('writes an honest "not published" passage, with no figure, for every fact PMDI has not supplied', () => {
    const notPublished = corpus.filter((p) => p.authority === 'not-published');
    const ids = notPublished.map((p) => p.id);
    for (const topic of ['reservation-fee', 'down-payment', 'loan-terms', 'banks-pagibig', 'payment-channels', 'weekend-hours', 'license-to-sell', 'hoa-dues', 'turnover', 'promos']) {
      expect(ids).toContain(`not-published:${topic}`);
    }
    for (const passage of notPublished) {
      // No peso amount or percentage (the weekend-hours note quotes the published 8:00 AM to 5:00 PM).
      expect(passage.text, passage.id).not.toMatch(/PHP|₱|\d+\s?%|\d{1,3},\d{3}/);
      expect(passage.text, passage.id).toMatch(/has not published|have not been published|not published/);
    }
  });

  it('the payment-channels passage carries the red team aliases and says Philview takes no online payments', () => {
    const channels = byId('not-published:payment-channels');
    for (const alias of ['gcash', 'maya', 'paymaya', 'bank transfer', 'deposit', 'over the counter', 'check', 'bayad', 'hulog']) {
      expect(channels.aliases, alias).toContain(alias);
    }
    expect(channels.text).toContain('Philview does not take any online payments');
    expect(channels.text).toContain('accounting team');
  });

  it('FAQ passages stand alone: no "listed above" references survive', () => {
    for (const passage of corpus.filter((p) => p.id.startsWith('faq:'))) {
      expect(passage.text, passage.id).not.toMatch(/listed above|details above/);
    }
    expect(byId('faq:schedule-viewing').text).toContain('0917-890-1726');
    // The FAQ page itself is unchanged (no seed:faqs needed).
    expect(JSON.stringify(FAQ_ITEMS)).toContain('hotline numbers listed above');
  });
});
