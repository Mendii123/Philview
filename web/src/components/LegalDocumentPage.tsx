'use client';

import React from 'react';
import { TitleBlock } from '@/components/TitleBlock';
import { Button } from './ui/button';
import { getLegalDocument, LEGAL_DRAFT_NOTICE, type LegalDocumentId } from '@/lib/legal';
import { openCookieSettings } from '@/lib/cookieConsent';
import { Notice } from '@/components/Notice';

const EMAIL = /([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/;

/** Team QA 2026-10-26: an email address in the text opens the reader's own mail app. */
function withEmailLinks(text: string): React.ReactNode {
  return text.split(EMAIL).map((part, index) =>
    index % 2 === 1 ? (
      <a key={index} href={`mailto:${part}`} className="text-primary-ink underline underline-offset-2">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

interface LegalDocumentPageProps {
  documentId: LegalDocumentId;
  onNavigate: (page: string) => void;
}

/** Renders Terms, Privacy Policy or Cookie Policy from src/lib/legal/legalDocuments.json. */
export function LegalDocumentPage({ documentId, onNavigate }: LegalDocumentPageProps) {
  const legalDocument = getLegalDocument(documentId);

  return (
    <div className="flex flex-1 flex-col bg-surface-marketing">
      <div className="flex-1">
        <section className="bg-card">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 [&>*]:max-w-3xl py-16 md:py-20">
            {/* The version and date are a real fact about the document, which is exactly what a
                title block's right-hand cell is for -- a sheet number, a revision, a date. */}
            <TitleBlock
              eyebrow="Legal"
              heading={legalDocument.title}
              // The wording is deliberately UNCHANGED from before the title block. Compressing it
              // to `v0.1.0 · 2026-09-11` to suit the cell was a user-facing copy edit made as a
              // side effect of a layout change -- `legal-pages.spec.ts` pins this exact string,
              // and the Terms text itself refers to "the version number and last updated date",
              // so on a legal page clarity beats fitting the drawing convention.
              meta={`Version ${legalDocument.version} · Last updated ${legalDocument.lastUpdated}`}
            />
            {legalDocument.status === 'draft' ? (
              // Was `border-amber-300 bg-amber-50 text-amber-900` -- the same tinted-box-with-a
              // -matching-outline shape Bench rejected on the status badge, in its non-opacity
              // form, so the status test's regex never saw it. A draft banner is *the one thing
              // on the page needing attention*, which is the definition of the gold annotation
              // mark, so it gets that instead of a colour wash: solid ground, hairline rule, gold
              // bar. Same device as the site plan's "indicative only" note.
              <Notice tone="warning" role="note" className="mt-6">
                {LEGAL_DRAFT_NOTICE}
              </Notice>
            ) : null}

            <div className="mt-10 space-y-10">
              {legalDocument.sections.map((section) => (
                <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`}>
                  <h2 id={`${section.id}-heading`} className="text-xl font-semibold text-foreground">
                    {section.heading}
                  </h2>
                  {section.paragraphs.map((paragraph, index) => (
                    <p key={index} className="mt-3 text-base leading-7 text-foreground">
                      {withEmailLinks(paragraph)}
                    </p>
                  ))}
                  {section.items?.length ? (
                    <ul className="mt-3 list-disc space-y-2 pl-6 text-base leading-7 text-foreground">
                      {section.items.map((item, index) => (
                        <li key={index}>{withEmailLinks(item)}</li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>

            {documentId === 'cookies' ? (
              <Button type="button" className="mt-10" onClick={openCookieSettings}>
                Change cookie settings
              </Button>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
