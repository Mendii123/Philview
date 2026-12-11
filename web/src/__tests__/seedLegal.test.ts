import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildSeedDocuments } = require('../../scripts/seed-legal.js') as {
  buildSeedDocuments: () => Array<{ id: string; data: Record<string, unknown> }>;
};

describe('seed-legal payload', () => {
  const docs = buildSeedDocuments();

  it('seeds Terms and Privacy only — the Cookie Policy is web-only', () => {
    expect(docs.map((d) => d.id).sort()).toEqual(['privacy', 'terms']);
  });

  it('writes exactly the fields Android reads, all strings and arrays — no timestamps', () => {
    for (const { data } of docs) {
      expect(Object.keys(data).sort()).toEqual(['lastUpdated', 'sections', 'status', 'title', 'version']);
      for (const key of ['lastUpdated', 'status', 'title', 'version']) expect(typeof data[key]).toBe('string');
    }
  });

  it('gives every section a paragraphs array and an items array', () => {
    for (const { data } of docs) {
      for (const section of data.sections as Array<Record<string, unknown>>) {
        expect(Array.isArray(section.paragraphs)).toBe(true);
        expect(Array.isArray(section.items)).toBe(true);
      }
    }
  });
});
