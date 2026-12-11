import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * The property-list cache (2026-09-15, A4 performance).
 *
 * Seven client call sites each re-read the whole `properties` collection on mount, so one session's
 * Landing -> Properties -> detail -> back paid four full collection reads for the same handful of
 * documents. `fetchProperties()` now caches in the browser for a short TTL and shares an in-flight
 * request.
 *
 * These pin the three properties that make that safe rather than merely fast: the cache is
 * **browser-only** (the server-side `/api/image-search` caller must be unaffected, because module
 * state there is shared across every request the instance handles), concurrent callers get **one**
 * network read, and `invalidatePropertiesCache()` really drops it -- a staff member whose listing
 * was just approved must not be told for a minute that it does not exist.
 *
 * `firebase/firestore` and the Firebase client are mocked because neither can be imported in the
 * node test environment without a real app, the same reason the rules suites read their files as
 * text.
 */
const { getDocsMock } = vi.hoisted(() => ({ getDocsMock: vi.fn() }));

vi.mock('firebase/firestore', () => ({
  getDocs: getDocsMock,
  collection: vi.fn(() => ({})),
  query: vi.fn(() => ({})),
}));
vi.mock('@/lib/firebaseClient', () => ({ db: {} }));

const snapshotOf = (ids: string[]) => ({
  docs: ids.map((id) => ({ id, data: () => ({ name: id }) })),
});

describe('fetchProperties cache', () => {
  beforeEach(async () => {
    vi.resetModules();
    getDocsMock.mockReset();
    getDocsMock.mockResolvedValue(snapshotOf(['a', 'b']));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads Firestore once for repeated calls within the TTL', async () => {
    vi.stubGlobal('window', {});
    const { fetchProperties } = await import('@/lib/properties');
    await fetchProperties();
    await fetchProperties();
    await fetchProperties();
    expect(getDocsMock).toHaveBeenCalledTimes(1);
  });

  it('shares one read between callers that start together', async () => {
    vi.stubGlobal('window', {});
    const { fetchProperties } = await import('@/lib/properties');
    await Promise.all([fetchProperties(), fetchProperties(), fetchProperties()]);
    expect(getDocsMock).toHaveBeenCalledTimes(1);
  });

  it('invalidatePropertiesCache() forces the next call back to Firestore', async () => {
    vi.stubGlobal('window', {});
    const { fetchProperties, invalidatePropertiesCache } = await import('@/lib/properties');
    await fetchProperties();
    invalidatePropertiesCache();
    await fetchProperties();
    expect(getDocsMock).toHaveBeenCalledTimes(2);
  });

  it('does NOT cache when there is no window -- the server caller is unaffected', async () => {
    // The three tests above stub a `window` in; this one deliberately does not, which is the
    // server's shape. Asserting the absence is what makes this a test of the guard rather than an
    // accident of the runner.
    expect(typeof globalThis.window).toBe('undefined');
    const { fetchProperties } = await import('@/lib/properties');
    await fetchProperties();
    await fetchProperties();
    expect(getDocsMock).toHaveBeenCalledTimes(2);
  });

  it('does not let a read that started before an invalidation repopulate the cache', async () => {
    // The accountant's dashboard reads on mount; while that is in flight the accountant edits a
    // property and `invalidatePropertiesCache()` runs. The older read must not then write its
    // pre-edit list back into the cache -- if it does, the invalidator is undone by the very
    // request it meant to discard and the stale list is served for a further TTL.
    vi.stubGlobal('window', {});
    let resolveFirst: (v: unknown) => void = () => {};
    getDocsMock.mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }));
    const { fetchProperties, invalidatePropertiesCache } = await import('@/lib/properties');

    const inFlight = fetchProperties();
    invalidatePropertiesCache();
    resolveFirst(snapshotOf(['stale']));
    await inFlight;

    getDocsMock.mockResolvedValue(snapshotOf(['fresh']));
    const after = await fetchProperties();
    expect(after.map((p) => p.id)).toEqual(['fresh']);
    expect(getDocsMock).toHaveBeenCalledTimes(2);
  });

  it('a superseded request does not clear a newer one from the in-flight slot', async () => {
    // Otherwise the first request's `finally` drops the second request's slot and a third caller
    // opens a third network read -- defeating the sharing this cache is partly for.
    vi.stubGlobal('window', {});
    let resolveFirst: (v: unknown) => void = () => {};
    let resolveSecond: (v: unknown) => void = () => {};
    getDocsMock.mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }));
    getDocsMock.mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve; }));
    const { fetchProperties, invalidatePropertiesCache } = await import('@/lib/properties');

    const first = fetchProperties();
    invalidatePropertiesCache();
    const second = fetchProperties();
    resolveFirst(snapshotOf(['stale']));
    await first;

    const third = fetchProperties();          // must join `second`, not open a third read
    resolveSecond(snapshotOf(['fresh']));
    const [, thirdValue] = await Promise.all([second, third]);
    expect(getDocsMock).toHaveBeenCalledTimes(2);
    // The value assertion is what makes this discriminating. Without it the test also passes on the
    // broken implementation, but for the wrong reason: there, the superseded first request has
    // already written its stale list into the cache, so the third call is served from cache and the
    // request count stays at 2 anyway. Asserting the third caller sees the SECOND request's data is
    // the only way to tell "joined the in-flight request" apart from "read a cache it should not
    // have had".
    expect(thirdValue.map((p) => p.id)).toEqual(['fresh']);
  });
});
