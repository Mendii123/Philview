'use client';
import React from 'react';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { TitleBlock } from '@/components/TitleBlock';
// Guide content lives in src/lib/knowledgeBase.ts so this page and Philip's
// chat knowledge context share one source of truth.
import { BUYING_GUIDE_STEPS as GUIDE_STEPS } from '@/lib/knowledgeBase';

interface BuyersGuidePageProps {
  onNavigate: (page: string) => void;
}

// Q87 N13: where each step can be acted on. Kept here, not in knowledgeBase.ts: the step TEXT is
// shared with Philip, the buttons are this page's own. Indexed by step; a step with no entry has
// no button.
const STEP_ACTIONS: Record<number, Array<{ page: string; label: string }>> = {
  1: [{ page: 'properties', label: 'Browse properties and the site plan' }],
  2: [{ page: 'properties', label: 'Compare listings' }],
  3: [{ page: 'faqs', label: 'Read the FAQs' }],
  4: [
    { page: 'appointments', label: 'Schedule a site visit' },
    { page: 'contact', label: 'Contact us' },
  ],
};

export function BuyersGuidePage({ onNavigate }: BuyersGuidePageProps) {
  return (
    <div className="flex flex-1 flex-col bg-surface-marketing">
      <div className="flex-1">
      <section className="bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 [&>*]:max-w-5xl py-20 md:py-24">
          <TitleBlock eyebrow="Resources" heading="Buyer's Guide">
            <h2 className="text-2xl font-semibold text-foreground">Find Your Forever Home with Philstar</h2>
            <p className="text-base text-muted-foreground">
              Buying a house or a lot is a major milestone. At Philstar Marketing &amp; Development Inc. (PMDI), we are committed to helping you make informed
              decisions with ease and confidence.
            </p>
          </TitleBlock>
          <div className="grid gap-4 mt-12">
            {GUIDE_STEPS.map((step, index) => (
              <Card key={step.title} className="border-border">
                <CardContent className="p-6 space-y-2">
                  <p className="text-xs uppercase tracking-[0.2em] text-annotation-ink">Step {index + 1}</p>
                  <h3 className="text-lg font-semibold text-foreground">{step.title}</h3>
                  <p className="text-sm text-muted-foreground">{step.body}</p>
                  {STEP_ACTIONS[index] ? (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {STEP_ACTIONS[index].map((action) => (
                        <Button key={action.page} variant="outline" size="sm" onClick={() => onNavigate(action.page)}>
                          {action.label}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
          {/* The housing-loan calculator left this page in team QA batch 6 (QF-3); it stays on each listing. */}
        </div>
      </section>
      </div>
    </div>
  );
}
