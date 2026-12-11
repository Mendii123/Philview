import { describe, it, expect } from 'vitest';
import { faqMatchesQuery, type FaqItem } from '@/components/FaqsPage';

const sampleItem: FaqItem = {
  id: 'sample',
  question: 'How can I schedule a site visit?',
  answer: [
    { type: 'p', text: 'Reach out via our contact form or hotline.' },
    {
      type: 'ul',
      items: [
        { label: 'Bulacan:', text: 'Cellphone: 0917-770-1291' },
        { text: 'We look forward to hearing from you.' },
      ],
    },
  ],
};

describe('faqMatchesQuery', () => {
  it('matches on question text', () => {
    expect(faqMatchesQuery(sampleItem, 'site visit')).toBe(true);
  });

  it('matches on answer paragraph text', () => {
    expect(faqMatchesQuery(sampleItem, 'hotline')).toBe(true);
  });

  it('matches on answer list item text', () => {
    expect(faqMatchesQuery(sampleItem, 'hearing from you')).toBe(true);
  });

  it('matches on answer list item label', () => {
    expect(faqMatchesQuery(sampleItem, 'Bulacan')).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(faqMatchesQuery(sampleItem, 'BULACAN')).toBe(true);
  });

  it('returns true for an empty or whitespace-only query', () => {
    expect(faqMatchesQuery(sampleItem, '')).toBe(true);
    expect(faqMatchesQuery(sampleItem, '   ')).toBe(true);
  });

  it('returns false when nothing matches', () => {
    expect(faqMatchesQuery(sampleItem, 'nonexistent term')).toBe(false);
  });
});
