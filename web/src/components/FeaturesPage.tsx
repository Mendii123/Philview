'use client';

import * as React from 'react';
import { TitleBlock } from './TitleBlock';
import { AppDownloadCard, PlatformFeaturesSection } from './PlatformFeatures';
import { Button } from './ui/button';
import { PLATFORM_FEATURES } from '@/lib/platformFeatures';

/**
 * `/features` — the logged-out explanation of the product, at more length than the landing page.
 *
 * Kept as its own destination rather than only a landing section because the landing page has a
 * different job: it is PMDI's front door and carries the company story. Someone sent a link to "what
 * does this actually do" should land on the answer, not scroll past a hero to find it.
 *
 * Uses `bg-surface-marketing` for the outer wrapper and `bg-card` for content, per the public-page
 * rule — hardcoding light colours here is what previously made token-coloured text invisible in dark
 * mode, so this page is checked in both.
 */
export function FeaturesPage({ onNavigate }: { onNavigate: (page: string) => void }) {
  const androidOnly = PLATFORM_FEATURES.filter((f) => f.platform === 'android').length;

  return (
    <div className="flex-1 bg-surface-marketing">
      <div className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:px-8 [&>*]:max-w-5xl">
        <TitleBlock
          eyebrow="The platform"
          heading="Everything Philview does"
          meta={`${PLATFORM_FEATURES.length} capabilities · ${androidOnly} needs the phone`}
        >
          <p className="max-w-2xl text-muted-foreground">
            Philview is a property platform built for one estate — Malolos Heights — rather than a
            generic listings feed. PMDI markets both the house designs and the estate lots
            themselves, and this covers the whole path: finding a home or a parcel, seeing how it
            would be furnished, booking a viewing, and following the money afterwards.
          </p>
        </TitleBlock>
      </div>

      {/*
        `detail` is what makes this page different from the landing section, which shows the same
        eight features as one-line summaries. Both rendered the long text until 2026-09-21, so the
        two pages were advertising the same product twice at the same length.
        The estate sheet is suppressed here: this page opens with its own TitleBlock, and a second
        full-width plate immediately under it would compete with the heading rather than support it.
      */}
      <PlatformFeaturesSection
        heading="Capability by capability"
        intro="Each one, with the limits stated. The limits are the part worth reading — they are what the system genuinely commits to."
        variant="detail"
        showSheet={false}
      />

      <AppDownloadCard />

      <section className="bg-card py-20">
        <div className="mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-semibold text-foreground md:text-3xl">
            Ready to look around?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">
            Browsing the estate — its house designs and its lots — needs no account. You only sign
            in once you want to save a property, book a viewing or follow a purchase.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => onNavigate('properties')}>Browse homes and lots</Button>
            <Button variant="outline" onClick={() => onNavigate('contact')}>
              Talk to PMDI
            </Button>
          </div>
        </div>
      </section>

    </div>
  );
}
