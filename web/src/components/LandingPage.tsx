'use client';
import { resolvePropertyImage } from '@/lib/propertyImages';
import React, { useEffect, useState } from 'react';
import { TAKEN_LISTING_NOTICE, isListingRestricted } from '@/lib/listingAccess';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { fetchProperties, type PropertyRecord } from '@/lib/properties';
import { PlatformFeaturesSection } from './PlatformFeatures';
import { ArShowcase } from './home/ArShowcase';
import { WhatIsPhilview } from './home/WhatIsPhilview';
import { PhilipBand } from './home/PhilipBand';
import type { PhilipAccess } from '@/lib/philipChat';
import { ShowcaseVideo } from './home/ShowcaseVideo';
import { SHOWCASE_MEDIA } from './home/showcaseMedia';
import { PropertyStatus } from './PropertyStatus';
import { ANDROID_APP_DOWNLOAD_URL } from '@/lib/appDownload';
import { EmptyState } from './EmptyState';
import { Building2 } from 'lucide-react';
import { PROJECT_PARTNERS, hasProjectPartners } from '@/lib/partners';
import { ImageWithFallback } from './figma/ImageWithFallback';
import dynamic from 'next/dynamic';
import { hasViewableModel } from './PropertyModelDialog';
import { HOMEPAGE_FEATURED_LIMIT, selectFeaturedProperties } from '@/lib/featuredProperties';
import { Box } from 'lucide-react';

/**
 * Loaded on demand, never with the page.
 *
 * `AppShell` keeps `LandingPage` STATIC on purpose -- it is `/` -- so anything imported here
 * statically ships to every anonymous visitor whether or not they ever press the button. The
 * dialog pulls in Radix's dialog and the `<model-viewer>` wiring, which is exactly the kind of
 * weight the 2,025 KiB -> 1,136 KiB split existed to remove.
 *
 * `ssr: false` because nothing here needs crawling: the card's name, location and status are
 * already in the server-rendered HTML, and a 3D model is not indexable content.
 */
const PropertyModelDialog = dynamic(
  () => import('./PropertyModelDialog').then((m) => m.PropertyModelDialog),
  { ssr: false }
);

interface LandingPageProps {
  onNavigate: (page: string) => void;
  /** Philip's widget mounts only for a signed-in client; everyone else is sent to sign in. */
  philipAccess?: PhilipAccess;
}


export function LandingPage({ onNavigate, philipAccess = 'chat' }: LandingPageProps) {
  // Which property's model is open, or null. One dialog for the whole grid rather than one per
  // card -- three mounted dialogs would be three copies of the viewer for a control most visitors
  // never press.
  const [modelProperty, setModelProperty] = useState<PropertyRecord | null>(null);
  // Starts EMPTY and loading -- the Q56 rule PropertiesPage follows. The old `mockProperties` seed
  // painted fabricated listings until Firestore answered, and since none of them has a model, under
  // QA #2's rule it would now only have painted a false empty state first.
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // QA #2 (Bench, 2026-10-01): the newest three AVAILABLE properties with a viewable 3D model --
  // this grid is the "View in 3D" teaser. The rest of the catalogue is behind "See More Projects".
  const featured = selectFeaturedProperties(properties, hasViewableModel);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const data = await fetchProperties();
        if (isMounted && data.length) {
          setProperties(data);
        }
      } catch (error) {
        console.error('Failed to load properties from Firestore', error);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="flex flex-1 flex-col bg-surface-marketing">
      <div className="flex-1">
      <section className="relative overflow-hidden bg-surface-deep text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.12),_transparent_55%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(120deg,_rgba(15,32,56,0.9)_0%,_rgba(15,32,56,0.65)_45%,_rgba(15,32,56,0.92)_100%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 md:py-28">
          <div className="grid gap-16 lg:grid-cols-[1.1fr_0.9fr] items-center">
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <span className="text-sm uppercase tracking-[0.3em] text-white/70">Philview · Malolos Heights Estate</span>
              </div>
              <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1 space-y-3">
                {/* leading-[1.25], not [1.1]. At 48px a 1.1 line-box is 52.8px against a 108px
                    scrollHeight, so "Thriving Communities" was being shaved on the live homepage --
                    diagnosed while the display face was still Fraunces, whose deep descenders made it
                    worse. `pb-1` covers the last line's descender, which no line-height can reach.
                    Keep both: the headline must not clip in ANY display face, and measuring is the
                    check -- scrollHeight must equal clientHeight. */}
                <h1 className="font-display text-4xl md:text-5xl font-semibold leading-[1.25] pb-1">
                  See your home in your space <span className="italic">&mdash; then furnish it.</span>
                </h1>
                <p className="text-sm uppercase tracking-[0.25em] text-white/70">Philstar Marketing &amp; Development &middot; since 1986</p>
              </div>
              {/* Bench, 2026-09-28: the recording is the first thing a visitor sees at EVERY width.
                  Below lg the big phone frame has no room, so a small window sits beside the
                  headline instead; above lg the frame on the right takes over. Only the visible one
                  ever swaps its poster for the clip (ShowcaseVideo observes intersection). */}
              <ShowcaseVideo
                mp4={SHOWCASE_MEDIA.hero.mp4}
                webm={SHOWCASE_MEDIA.hero.webm}
                poster={SHOWCASE_MEDIA.hero.poster}
                alt={SHOWCASE_MEDIA.hero.alt}
                frame="phone"
                eager
                className="mx-0 w-24 shrink-0 p-1 sm:w-32 lg:hidden"
              />
              </div>
              <div className="h-[3px] w-10 bg-annotation" />
              {/* Bench, 2026-09-28: "too wordy". One line; lots are still named, in the CTA below. */}
              <p className="text-lg text-white/80 max-w-xl">
                PMDI homes at true scale on your Android phone &mdash; walk through and furnish them before you buy.
              </p>
              <div id="hero-actions" className="flex flex-col sm:flex-row gap-4">
                <Button size="lg" className="bg-primary text-primary-foreground hover:bg-primary/90" asChild>
                  <a href={ANDROID_APP_DOWNLOAD_URL} target="_blank" rel="noreferrer noopener">
                    Get the Android app
                  </a>
                </Button>
                <Button size="lg" variant="onDark" asChild>
                  <a href="#ar">See how AR works</a>
                </Button>
                <Button size="lg" variant="onDark" onClick={() => onNavigate('properties')}>
                  Browse Homes &amp; Lots
                </Button>
              </div>
            </div>
            {/* The first thing a visitor sees is the house standing in a real room -- captured from
                the Android app. The poster is the LCP element, so it loads eagerly; the clip only
                swaps in once idle and never under reduced motion (ShowcaseVideo). */}
            <ShowcaseVideo
              mp4={SHOWCASE_MEDIA.hero.mp4}
              webm={SHOWCASE_MEDIA.hero.webm}
              poster={SHOWCASE_MEDIA.hero.poster}
              alt={SHOWCASE_MEDIA.hero.alt}
              frame="phone"
              eager
              // 15rem, not the frame's default 18rem: at 18rem it reached the bottom of a laptop-height
              // hero, under the floating get-app box.
              className="hidden lg:block max-w-[15rem]"
            />
          </div>
        </div>
      </section>

      {/*
        The public site showed projects, history and partners and never said what the PRODUCT is.
        A visitor could read the whole page without learning there is AR, an assistant, a live site
        plan or an account portal -- so these three sections come before the company story.
      */}
      {/* Respondent feedback 2026-10-27 (item 8): what PHILVIEW is and how it helps buyers, in brief. */}
      <WhatIsPhilview />
      <ArShowcase />
      {/* AR has its own section above, so its card leaves this grid -- which also balances it
          (six cards, two columns; seven left an orphan cell). */}
      <PlatformFeaturesSection excludeIds={['ar']} intro="Everything else in the portal and the app." />

      <section className="py-24 bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-12">
            <div>
              <h2 className="font-display text-3xl md:text-4xl font-semibold text-foreground">Explore Our Latest Projects</h2>
            </div>
            <Button variant="outline" onClick={() => onNavigate('featured-projects')}>
              See More Projects
            </Button>
          </div>
          {isLoading ? (
            // A sized, quiet block while Firestore answers (the RouteFallback idea), so the cards
            // arriving do not shift the page under a reader who has already scrolled.
            <div className="grid gap-6 md:grid-cols-3" role="status" aria-label="Loading projects" aria-busy="true">
              {Array.from({ length: HOMEPAGE_FEATURED_LIMIT }, (_, i) => (
                <div key={i} className="h-72 border border-border bg-card" />
              ))}
            </div>
          ) : featured.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No projects to show yet."
              hint="Available homes with a 3D model appear here as they are published."
            />
          ) : (
            // Three across from md up, so three cards are one row -- never two plus an orphan.
            <div className="grid gap-6 md:grid-cols-3">
              {featured.map((property) => (
                <Card key={property.id} className="border-border overflow-hidden">
                  <div className="relative">
                    <ImageWithFallback
                      src={resolvePropertyImage(property.type, property.image, property.images)}
                      alt={property.name}
                      className="h-44 w-full object-cover"
                    />
                    {/*
                      CLICK, not hover. Hover does not exist on touch, which is most of a property
                      site's traffic, and these models are 0.69-6.89 MB -- hover-to-load would spend
                      a visitor's data on a pointer passing over a card. A button also gives the
                      control an accessible name and a keyboard path, which a hover target has not.
                    */}
                    {hasViewableModel(property) && !isListingRestricted(property) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="absolute bottom-3 right-3 gap-1.5"
                        onClick={() => setModelProperty(property)}
                        aria-label={`View ${property.name} in 3D`}
                      >
                        <Box className="h-4 w-4" aria-hidden="true" />
                        View in 3D
                      </Button>
                    ) : null}
                  </div>
                  <CardContent className="p-6 space-y-2">
                    <PropertyStatus status={property.status} className="text-xs" />
                    <h3 className="text-lg font-semibold text-foreground">{property.name}</h3>
                    <p className="text-sm text-muted-foreground">{isListingRestricted(property) ? TAKEN_LISTING_NOTICE : property.location}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </section>

      <PhilipBand access={philipAccess} />

      <section className="py-24 bg-surface-marketing">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-4">
          <h2 className="font-display text-3xl md:text-4xl font-semibold text-foreground">Our Journey</h2>
          <Button
            className="bg-primary hover:bg-primary/90"
            onClick={() => onNavigate('our-story')}
          >
            Learn Our Story
          </Button>
        </div>
      </section>


      <PropertyModelDialog
        property={modelProperty}
        open={modelProperty !== null}
        onOpenChange={(next) => {
          if (!next) setModelProperty(null);
        }}
      />

      {hasProjectPartners() && (
        <section className="py-24 bg-card">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-3xl md:text-4xl font-semibold text-foreground mb-12">Our Project Partners</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              {PROJECT_PARTNERS.map((partner) => (
                <div
                  key={partner.name}
                  className="flex h-24 items-center justify-center rounded-surface border border-border bg-card px-4"
                >
                  {partner.logoUrl ? (
                    <ImageWithFallback
                      src={partner.logoUrl}
                      alt={partner.name}
                      className="max-h-12 w-auto object-contain"
                    />
                  ) : (
                    <span className="text-center text-sm font-medium text-foreground">{partner.name}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      </div>
    </div>
  );
}
