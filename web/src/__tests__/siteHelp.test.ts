import { describe, it, expect } from 'vitest';
import { getRolePageIds } from '@/lib/appRoutes';
import { CLIENT_PAGE_HELP, SITE_FEATURE_HELP } from '@/lib/siteHelp';
import { buildCorpus } from '@/lib/philip/corpus';

describe('site help: the page map is the source of truth for what Philip knows about pages (2026-10-04)', () => {
  it('every customer page has a one-line description, and no description names a page that does not exist', () => {
    const pages = getRolePageIds('client');
    expect(Object.keys(CLIENT_PAGE_HELP).sort()).toEqual([...pages].sort());
    for (const [page, help] of Object.entries(CLIENT_PAGE_HELP)) {
      expect(help.title, page).toBeTruthy();
      expect(help.does.length, page).toBeGreaterThan(20);
    }
  });

  it('every page and site feature becomes a corpus passage, so a new page needs no Philip code', () => {
    const ids = new Set(buildCorpus().map((p) => p.id));
    for (const page of Object.keys(CLIENT_PAGE_HELP)) expect(ids.has(`site:page:${page}`), page).toBe(true);
    for (const feature of SITE_FEATURE_HELP) expect(ids.has(`site:feature:${feature.id}`), feature.id).toBe(true);
  });

  it('the how-tos Philip was missing are covered (cancel a document request, Clear all, past conversations, password, the app)', () => {
    const text = buildCorpus().filter((p) => p.id.startsWith('site:')).map((p) => p.text).join('\n');
    expect(text).toMatch(/Cancel request/);
    expect(text).toMatch(/Mark all read/);
    expect(text).toMatch(/Clear all/);
    expect(text).toMatch(/Past conversations/);
    expect(text).toMatch(/password/i);
    expect(text).toMatch(/My Interior Requests/);
    expect(text).toMatch(/Get the app|Download the app/);
  });
});
