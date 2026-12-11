import { describe, it, expect } from 'vitest';
import {
  CSP_REPORT_MAX_BYTES,
  blockedKey,
  extractCspReportEntries,
  formatCspViolation,
  summariseCspViolations,
} from '@/lib/cspReport';

/**
 * `/api/csp-report` is the only way Report-Only mode tells anyone anything, and until 2026-09-23 it
 * was discarding the loudest pages. Chrome's Reporting API sends every violation a page emits within
 * about a minute as ONE batched POST; a single Map View emits ~217 of them, and the route's 64 KB cap
 * answered those batches 413 — 21 of the 50 report POSTs in the preceding 30 days, 100-161 KB each.
 * So "the endpoint has been quiet" was never evidence that enforcing was safe.
 */

// Shaped like what Chrome actually sends: `originalPolicy` alone is ~1.4 KB per report.
const reportingApiEntry = (body: Record<string, unknown> = {}) => ({
  type: 'csp-violation',
  age: 12,
  url: 'https://philview.org/properties',
  user_agent: 'Mozilla/5.0',
  body: {
    documentURL: 'https://philview.org/properties',
    effectiveDirective: 'font-src',
    blockedURL: 'https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2',
    sourceFile: 'https://maps.googleapis.com/maps-api-v3/api/js/66/4d/common.js',
    lineNumber: 12,
    columnNumber: 40,
    originalPolicy: `connect-src 'self' ${'https://example.invalid '.repeat(56)}`,
    disposition: 'report',
    statusCode: 200,
    ...body,
  },
});

describe('the size cap admits a real batch', () => {
  it('admits the largest batch production answered 413 (161 KB)', () => {
    expect(CSP_REPORT_MAX_BYTES).toBeGreaterThan(161_000);
  });

  it('fits one Map View as Chrome batches it, which the old 64 KB cap refused', () => {
    const batch = JSON.stringify(Array.from({ length: 217 }, () => reportingApiEntry()));
    expect(batch.length).toBeGreaterThan(64 * 1024);
    expect(batch.length).toBeLessThan(CSP_REPORT_MAX_BYTES);
  });
});

describe('extractCspReportEntries', () => {
  it('reads the Reporting API shape — an ARRAY of {type, body}', () => {
    const entries = extractCspReportEntries([reportingApiEntry(), reportingApiEntry()]);
    expect(entries).toHaveLength(2);
    expect(entries[0].effectiveDirective).toBe('font-src');
  });

  it('reads the legacy report-uri shape — {"csp-report": {...}}', () => {
    const entries = extractCspReportEntries({
      'csp-report': { 'effective-directive': 'connect-src', 'blocked-uri': 'blob' },
    });
    expect(entries).toEqual([{ 'effective-directive': 'connect-src', 'blocked-uri': 'blob' }]);
  });

  it('returns nothing for junk rather than throwing', () => {
    expect(extractCspReportEntries(null)).toEqual([]);
    expect(extractCspReportEntries('nope')).toEqual([]);
    expect(extractCspReportEntries([1, 'x', { noBody: true }])).toEqual([]);
  });
});

describe('blockedKey — what a policy decision needs, and no more', () => {
  it('collapses a URL to its origin, dropping keys and paths', () => {
    expect(blockedKey('https://maps.googleapis.com/maps/api/js?key=AIzaSyEXAMPLE&v=weekly')).toBe(
      'https://maps.googleapis.com',
    );
  });

  it('collapses every blob: URL to one key, in both spellings Chrome uses', () => {
    expect(blockedKey('blob:https://philview.org/8f1b73e4-5e04-4773-9c74-968ff7f8b697')).toBe('blob:');
    expect(blockedKey('blob')).toBe('blob:');
  });

  it('keeps the keywords that identify non-URL violations', () => {
    expect(blockedKey('eval')).toBe('eval');
    expect(blockedKey('inline')).toBe('inline');
    expect(blockedKey('data')).toBe('data:');
  });

  it('says unknown rather than inventing a value', () => {
    expect(blockedKey(undefined)).toBe('unknown');
    expect(blockedKey('')).toBe('unknown');
  });
});

describe('summariseCspViolations', () => {
  it('collapses 190 identical font violations into ONE line with a count', () => {
    const entries = extractCspReportEntries(Array.from({ length: 190 }, () => reportingApiEntry()));
    const summary = summariseCspViolations(entries);
    expect(summary).toHaveLength(1);
    expect(summary[0]).toMatchObject({
      directive: 'font-src',
      blocked: 'https://fonts.gstatic.com',
      count: 190,
    });
  });

  it('keeps different directives and origins apart', () => {
    const entries = extractCspReportEntries([
      reportingApiEntry(),
      reportingApiEntry({ effectiveDirective: 'img-src', blockedURL: 'https://maps.googleapis.com/maps/vt?pb=1' }),
      reportingApiEntry({ effectiveDirective: 'connect-src', blockedURL: 'blob' }),
      reportingApiEntry({ effectiveDirective: 'connect-src', blockedURL: 'blob' }),
    ]);
    const byKey = new Map(summariseCspViolations(entries).map((s) => [`${s.directive} ${s.blocked}`, s.count]));
    expect(byKey).toEqual(
      new Map([
        ['font-src https://fonts.gstatic.com', 1],
        ['img-src https://maps.googleapis.com', 1],
        ['connect-src blob:', 2],
      ]),
    );
  });

  it("never logs what a visitor typed: the document's query string is dropped", () => {
    const [s] = summariseCspViolations(
      extractCspReportEntries([reportingApiEntry({ documentURL: 'https://philview.org/properties?q=Juan+Dela+Cruz' })]),
    );
    expect(s.document).toBe('https://philview.org/properties');
  });

  it('carries the source file and line, so an eval report says where it came from', () => {
    const [s] = summariseCspViolations(
      extractCspReportEntries([
        reportingApiEntry({
          effectiveDirective: 'script-src',
          blockedURL: 'eval',
          sourceFile: 'https://philview.org/_next/static/chunks/abc.js?v=1',
          lineNumber: 3,
        }),
      ]),
    );
    expect(s.blocked).toBe('eval');
    expect(s.source).toBe('https://philview.org/_next/static/chunks/abc.js:3');
  });
});

describe('formatCspViolation', () => {
  it('keeps the [csp-report] prefix every log query greps for, and adds the count', () => {
    const line = formatCspViolation({
      directive: 'connect-src',
      blocked: 'https://www.google.com',
      document: 'https://philview.org/login',
      count: 3,
    });
    expect(line).toBe(
      '[csp-report] directive=connect-src blocked=https://www.google.com count=3 document=https://philview.org/login',
    );
  });

  it('appends the source only when there is one', () => {
    const line = formatCspViolation({
      directive: 'script-src',
      blocked: 'eval',
      document: 'https://philview.org/',
      count: 1,
      source: 'https://philview.org/_next/static/chunks/abc.js:3',
    });
    expect(line.endsWith(' source=https://philview.org/_next/static/chunks/abc.js:3')).toBe(true);
  });
});
