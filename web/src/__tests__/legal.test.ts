import { describe, it, expect } from 'vitest';
import legalData from '@/lib/legal/legalDocuments.json';
import {
  COOKIE_POLICY_VERSION,
  LEGAL_DOCUMENT_IDS,
  LEGAL_DRAFT_NOTICE,
  getLegalDocument,
  isLegalDocumentId,
} from '@/lib/legal';
import { COMPANY_EMAIL, COMPANY_NAME } from '@/lib/companyInfo';

/**
 * The legal documents are one JSON file rendered by web and seeded to Firestore for Android
 * (scripts/seed-legal.js). These tests pin the shape both platforms render, and the handful of
 * statements that exist only because they are TRUE of the system today — the spec's data
 * inventory (the "legal documents" design note (2026-09-11)). If a fact below stops
 * being true, change the system or the policy deliberately; do not just delete the assertion.
 */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (id: (typeof LEGAL_DOCUMENT_IDS)[number]) => JSON.stringify(getLegalDocument(id));

describe('legalDocuments.json structure', () => {
  it('holds exactly terms, privacy and cookies, each once', () => {
    expect(legalData.documents.map((d) => d.id).sort()).toEqual(['cookies', 'privacy', 'terms']);
  });

  it.each(LEGAL_DOCUMENT_IDS)('%s has the fields both platforms render', (id) => {
    const doc = getLegalDocument(id);
    expect(doc.title.trim()).not.toBe('');
    expect(doc.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(doc.lastUpdated).toMatch(ISO_DATE);
    expect(['draft', 'final']).toContain(doc.status);
    expect(doc.sections.length).toBeGreaterThan(0);
  });

  it.each(LEGAL_DOCUMENT_IDS)('%s has unique section ids and no empty text', (id) => {
    const doc = getLegalDocument(id);
    const ids = doc.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of doc.sections) {
      expect(section.heading.trim()).not.toBe('');
      const all = [...section.paragraphs, ...(section.items ?? [])];
      expect(all.length).toBeGreaterThan(0);
      for (const line of all) expect(line.trim()).not.toBe('');
    }
  });

  it('ships Terms and Privacy to Android and keeps the Cookie Policy web-only', () => {
    expect(getLegalDocument('terms').platforms).toEqual(['web', 'android']);
    expect(getLegalDocument('privacy').platforms).toEqual(['web', 'android']);
    expect(getLegalDocument('cookies').platforms).toEqual(['web']);
  });

  it('every document names the real company contact email', () => {
    for (const id of LEGAL_DOCUMENT_IDS) expect(text(id)).toContain(COMPANY_EMAIL);
  });

  it('every document is final: the partner sent the approved text (team QA 2026-10-26)', () => {
    for (const id of LEGAL_DOCUMENT_IDS) expect(getLegalDocument(id).status).toBe('final');
  });
});

describe('statements that must stay true of the system', () => {
  it('Terms keep the thesis-scope constraints', () => {
    for (const fact of ['does not accept online payments', '30 days', 'cannot approve', 'interior furniture only']) {
      expect(text('terms')).toContain(fact);
    }
  });

  it('Terms carry the interior customization policy Android shows before its furniture editor', () => {
    // Android looks the section up by this id (util/InteriorPolicy.kt); without it the editor stays locked.
    const section = getLegalDocument('terms').sections.find((s) => s.id === 'interior-editor');
    expect(section?.items?.length).toBeGreaterThan(0);
    expect(JSON.stringify(section)).toContain('not a contract, a renovation permit');
  });

  it('Privacy Policy keeps the verified data-inventory disclosures', () => {
    for (const fact of [
      '10173',
      'Singapore',
      'asia-southeast1',
      'Hugging Face',
      'does not save the photo',
      // QA #21: one Philip history for web and the app, 90 days (src/lib/chatRetention.ts); since
      // 2026-10-02 a new conversation keeps the old one under Past conversations, each deletable.
      'shared between the website and the Philview app',
      'older than 90 days are deleted automatically',
      'previous one is kept under Past conversations',
      'delete any past conversation at any time',
      'Cloudflare',
      'Resend',
      'National Privacy Commission',
      'Firebase Analytics',
    ]) {
      expect(text('privacy')).toContain(fact);
    }
  });

  it('Cookie Policy lists every browser-storage item in the inventory', () => {
    for (const name of ['IndexedDB', 'Cloudflare Turnstile', 'philview-dark-mode', '_ga', 'privacy-enhanced mode']) {
      expect(text('cookies')).toContain(name);
    }
  });
});

describe('legal.ts helpers', () => {
  it('recognises only the three document ids', () => {
    expect(isLegalDocumentId('terms')).toBe(true);
    expect(isLegalDocumentId('cookies')).toBe(true);
    expect(isLegalDocumentId('refunds')).toBe(false);
  });

  it('exposes the Cookie Policy version for consent storage', () => {
    expect(COOKIE_POLICY_VERSION).toBe(getLegalDocument('cookies').version);
  });

  it('builds the draft notice from the company name', () => {
    // Asserted as a finished literal, not by re-deriving the same template the source uses -- a
    // mirror-image assertion passes no matter what the template does, and that is exactly how
    // "Inc.." reached the rendered page. COMPANY_NAME already ends in a period.
    expect(LEGAL_DRAFT_NOTICE).toBe('Draft — pending review by Philstar Marketing & Development Inc.');
    expect(LEGAL_DRAFT_NOTICE).toContain(COMPANY_NAME);
    expect(LEGAL_DRAFT_NOTICE).not.toMatch(/\.\.$/);
  });
});
