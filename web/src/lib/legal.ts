import legalData from '@/lib/legal/legalDocuments.json';
import { COMPANY_NAME } from '@/lib/companyInfo';

/**
 * Terms, Privacy Policy and Cookie Policy — ONE source for both platforms.
 *
 * Web renders `legal/legalDocuments.json` directly (LegalDocumentPage). Android cannot import
 * this repo, so `npm run seed:legal` (scripts/seed-legal.js) copies every document whose
 * `platforms` includes "android" into Firestore `legalDocuments/{id}`, which Android's
 * LegalDocumentScreen reads. **Re-run the seed after every edit to the JSON**, or Android shows an
 * older version than web — the visible version and date on both platforms make that detectable.
 *
 * The text states only what the system verifiably does; see the data inventory in
 * the "legal documents" design note (2026-09-11). A new collection, third party or
 * tracker is a Privacy/Cookie Policy change too.
 */
export const LEGAL_DOCUMENT_IDS = ['terms', 'privacy', 'cookies'] as const;
export type LegalDocumentId = (typeof LEGAL_DOCUMENT_IDS)[number];
export type LegalPlatform = 'web' | 'android';

export type LegalSection = {
  id: string;
  heading: string;
  paragraphs: string[];
  items?: string[];
};

export type LegalDocument = {
  id: LegalDocumentId;
  title: string;
  version: string;
  lastUpdated: string;
  status: 'draft' | 'final';
  platforms: LegalPlatform[];
  sections: LegalSection[];
};

// The JSON's inferred type widens the unions to `string`; src/__tests__/legal.test.ts is what
// actually guarantees every document satisfies LegalDocument.
const DOCUMENTS = legalData.documents as LegalDocument[];

export function isLegalDocumentId(value: string): value is LegalDocumentId {
  return (LEGAL_DOCUMENT_IDS as readonly string[]).includes(value);
}

export function getLegalDocument(id: LegalDocumentId): LegalDocument {
  const found = DOCUMENTS.find((doc) => doc.id === id);
  if (!found) throw new Error(`Legal document "${id}" is missing from legalDocuments.json`);
  return found;
}

/** Stored with a cookie choice; a different value on a later visit means "ask again". */
export const COOKIE_POLICY_VERSION = getLegalDocument('cookies').version;

/**
 * Mirrored verbatim on Android (util/LegalDocuments.kt LEGAL_DRAFT_NOTICE) — no build-time link.
 *
 * No trailing period here: `COMPANY_NAME` already ends in one ("… Development Inc."), so appending
 * a second rendered "Inc.." on every legal page. The test asserts the finished literal rather than
 * re-deriving this same template, which is what let the original slip past a green suite.
 */
export const LEGAL_DRAFT_NOTICE = `Draft — pending review by ${COMPANY_NAME}`;
