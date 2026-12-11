import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPhilipContext } from '@/lib/philip/context';
import { CATALOGUE_FULL_CARDS_MAX, CATALOGUE_ROWS_MAX } from '@/lib/philip/config';
import type { PublicFacts } from '@/lib/philip/facts';
import { makeProperty, recordingDataSource } from './helpers/fakePhilipData';

/**
 * Replaces mcpPropertyContext.test.ts (Philip Grounded Core Plan, Phase 1). That suite pinned the TEXT
 * of the MCP `search_properties` call site because the 2026-09-16 defect (the customer's sentence
 * passed as a substring filter, so Philip denied real inventory) could not be tested any other way.
 * The routes no longer call MCP; this suite pins the BEHAVIOUR instead: the whole catalogue reaches
 * the Facts whatever the wording, and the customer's sentence is never used as a filter.
 */
const listing = (i: number) => makeProperty({ id: `p${i}`, name: `Listing ${String.fromCharCode(65 + i)}ster`, price: 5_000_000 + i * 100_000 });
const factsOf = (count: number): PublicFacts => ({
  catalogue: { state: 'loaded', data: Array.from({ length: count }, (_, i) => listing(i)), asOfMs: 0, stale: false },
  lots: { state: 'loaded', data: [], asOfMs: 0, stale: false }, venues: { state: 'loaded', data: [], asOfMs: 0, stale: false },
});

const contextFor = (message: string, count = 7) =>
  buildPhilipContext({
    data: recordingDataSource().data,
    publicFacts: factsOf(count),
    identity: { status: 'none' },
    message,
    history: [],
    now: new Date('2026-10-02T03:00:00Z'),
  });

describe('the catalogue in the Facts', () => {
  it('every listing reaches the Facts, whatever the customer typed (the sentence is never a filter)', async () => {
    for (const message of [
      'What properties do you have in Malolos Heights and what do they cost?',
      'which is the cheapest?',
      'What is the price of Tierra Vista?',
      'hello',
    ]) {
      const ctx = await contextFor(message);
      for (let i = 0; i < 7; i += 1) expect(ctx.text, message).toContain(`- ${listing(i).name} | Status:`);
      expect(ctx.text).toContain('These are ALL of PMDI\'s listings on Philview');
    }
  });

  it('keeps full cards for at least the production catalogue size (7)', () => {
    expect(CATALOGUE_FULL_CARDS_MAX).toBeGreaterThanOrEqual(7);
  });

  it('above the full-card limit, still lists every listing (compact rows), with full cards for the one asked about', async () => {
    const ctx = await contextFor(`how much is ${listing(11).name}?`, 15);
    for (let i = 0; i < 15; i += 1) expect(ctx.text).toContain(listing(i).name);
    expect(ctx.text).toContain('Details of the listings in this conversation:');
  });

  // Review 2026-10-02: above the row cap the header still said "ALL", so the model would have denied
  // a listing that exists.
  it('past the row cap the header says the list is cut, and a listing asked about by name still gets its card', async () => {
    const publicFacts = factsOf(45);
    if (publicFacts.catalogue.state !== 'loaded') throw new Error('fixture');
    // A distinctive name: the generated "Listing Xster" names are one letter apart, which the fuzzy
    // resolver rightly treats as ambiguous.
    publicFacts.catalogue.data[44] = makeProperty({ id: 'p44', name: 'Casa Zafiro', price: 9_400_000 });
    const ctx = await buildPhilipContext({
      data: recordingDataSource().data,
      publicFacts,
      identity: { status: 'none' },
      message: 'how much is Casa Zafiro?',
      history: [],
      now: new Date('2026-10-02T03:00:00Z'),
    });
    expect(ctx.text).not.toContain("These are ALL of PMDI's listings on Philview");
    expect(ctx.text).toContain(`Only the first ${CATALOGUE_ROWS_MAX} are listed below`);
    expect(ctx.text).toContain('45 listings');
    expect(ctx.text).toContain('- Casa Zafiro | Status:');
    expect(ctx.text).toContain('PHP 9,400,000');
  });

  it('neither chat route calls MCP or gates property data on the customer\'s keywords any more', () => {
    for (const route of ['src/app/api/chat/route.ts', 'src/app/api/mobile-agent/route.ts']) {
      const source = readFileSync(join(process.cwd(), route), 'utf8');
      expect(source, route).not.toMatch(/callMcpTool|buildMcpContextSummary|modelcontextprotocol|MCP_FIREBASE_URL/);
      expect(source, route).not.toMatch(/needsProperties|messageNeedsKnowledge\(/);
      expect(source, route).toMatch(/preparePhilipTurn\(/);
    }
  });
});
