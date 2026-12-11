import { describe, it, expect } from 'vitest';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  parseStoredConsent,
  readConsentState,
  writeConsent,
  type ConsentStorage,
} from '@/lib/cookieConsent';
import { getLegalDocument } from '@/lib/legal';

function memoryStorage(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  const storage: ConsentStorage = {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
  return { data, storage };
}

const throwingStorage: ConsentStorage = {
  getItem: () => {
    throw new Error('SecurityError: storage is disabled');
  },
  setItem: () => {
    throw new Error('SecurityError: storage is disabled');
  },
};

const record = (choice: string, policyVersion: string) =>
  JSON.stringify({ choice, policyVersion, decidedAt: '2026-09-11T08:00:00.000Z' });

describe('parseStoredConsent', () => {
  it('returns null when nothing is stored', () => {
    expect(parseStoredConsent(null, '1.0.0')).toBeNull();
  });

  it('returns null for unparseable JSON', () => {
    expect(parseStoredConsent('{nope', '1.0.0')).toBeNull();
  });

  it('returns null for an unknown choice', () => {
    expect(parseStoredConsent(record('maybe', '1.0.0'), '1.0.0')).toBeNull();
  });

  it('returns null when the Cookie Policy version changed, so the visitor is asked again', () => {
    expect(parseStoredConsent(record('accepted', '0.9.0'), '1.0.0')).toBeNull();
  });

  it('returns the record when it matches the current version', () => {
    expect(parseStoredConsent(record('rejected', '1.0.0'), '1.0.0')).toEqual({
      choice: 'rejected',
      policyVersion: '1.0.0',
      decidedAt: '2026-09-11T08:00:00.000Z',
    });
  });
});

describe('readConsentState', () => {
  it('is "unset" when there is no storage at all', () => {
    // Version strings are unique per test: writeConsent keeps an in-session fallback for blocked
    // storage, keyed by version, and a shared version would leak it between tests.
    expect(readConsentState(null, 'read-none')).toBe('unset');
  });

  it('is "unset" when storage throws (blocked site data)', () => {
    expect(readConsentState(throwingStorage, 'read-throws')).toBe('unset');
  });

  it('reads a stored choice', () => {
    const { storage } = memoryStorage({ [COOKIE_CONSENT_STORAGE_KEY]: record('accepted', 'read-ok') });
    expect(readConsentState(storage, 'read-ok')).toBe('accepted');
  });
});

describe('writeConsent', () => {
  it('stores choice, version and timestamp under the documented key', () => {
    const { data, storage } = memoryStorage();
    const saved = writeConsent('rejected', storage, 'write-ok', new Date('2026-09-11T08:00:00.000Z'));
    expect(saved).toEqual({ choice: 'rejected', policyVersion: 'write-ok', decidedAt: '2026-09-11T08:00:00.000Z' });
    expect(JSON.parse(data[COOKIE_CONSENT_STORAGE_KEY])).toEqual(saved);
    expect(readConsentState(storage, 'write-ok')).toBe('rejected');
  });

  it('remembers the choice for the session when storage refuses the write', () => {
    // Otherwise a visitor with blocked storage could never dismiss the banner.
    writeConsent('accepted', throwingStorage, 'write-blocked');
    expect(readConsentState(throwingStorage, 'write-blocked')).toBe('accepted');
  });
});

describe('the Cookie Policy text', () => {
  it('names the real storage key', () => {
    expect(JSON.stringify(getLegalDocument('cookies'))).toContain(COOKIE_CONSENT_STORAGE_KEY);
  });
});
