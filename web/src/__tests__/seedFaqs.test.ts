import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Module from 'node:module';
import { FAQ_ITEMS } from '@/lib/knowledgeBase';

/**
 * `npm run seed:faqs` copies FAQ_ITEMS into Firestore `faqs/` for Android by EVALUATING the array
 * literal out of knowledgeBase.ts. Any constant the literal refers to must be defined inside that
 * eval, or the seed throws a ReferenceError -- which LEGAL_INFO_NOTE did on 2026-10-01, the first
 * seed after the buyer-rights entries. This loads the script's own parser (never its `main`, which
 * writes production) and checks it reads the same entries the website renders.
 */
function loadSeedScript(): {
  loadFaqItems: () => Array<{ id: string; question: string }>;
  flattenFaqAnswer: (item: unknown) => string;
  CATEGORY_BY_ID: Record<string, string>;
} {
  const file = join(process.cwd(), 'scripts', 'seed-faqs.js');
  const source = readFileSync(file, 'utf8');
  const body = source.replace(/main\(\)\.catch[\s\S]*$/, 'module.exports = { loadFaqItems, flattenFaqAnswer, CATEGORY_BY_ID };');
  expect(body, 'could not cut the script before main()').not.toBe(source);
  const mod = new Module(file) as Module & { _compile: (code: string, filename: string) => void; paths: string[] };
  mod.paths = (Module as unknown as { _nodeModulePaths: (dir: string) => string[] })._nodeModulePaths(process.cwd());
  mod._compile(body, file);
  return mod.exports as ReturnType<typeof loadSeedScript>;
}

describe('seed:faqs reads the same FAQs the website shows', () => {
  const seed = loadSeedScript();
  const items = seed.loadFaqItems();

  it('parses every entry, in order', () => {
    expect(items.map((i) => i.id)).toEqual(FAQ_ITEMS.map((i) => i.id));
  });

  it('gives every entry a category (Android groups by it)', () => {
    expect(items.filter((i) => !seed.CATEGORY_BY_ID[i.id]).map((i) => i.id)).toEqual([]);
  });

  it('carries the not-legal-advice note into the buyer-rights answers', () => {
    const law = items.find((i) => i.id === 'law-missed-installments');
    expect(seed.flattenFaqAnswer(law)).toMatch(/^General information about Philippine law, not legal advice/);
  });
});
