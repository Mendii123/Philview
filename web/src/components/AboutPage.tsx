'use client';
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { TitleBlock } from '@/components/TitleBlock';
import { PROJECT_PARTNERS, hasProjectPartners } from '@/lib/partners';
import { COMPANY_MISSION, COMPANY_STORY_PARAGRAPHS, COMPANY_VISION } from '@/lib/companyProfile';

interface AboutPageProps {
  onNavigate: (page: string) => void;
}


export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div className="flex flex-1 flex-col bg-surface-marketing">
      <div className="flex-1">
      <section className="bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 md:py-24">
          <TitleBlock eyebrow="Since 1986" heading="Our Story">
            <div className="space-y-4 text-base text-muted-foreground">
              {/* Shared with Philip's knowledge corpus: edit the text in src/lib/companyProfile.ts. */}
              {COMPANY_STORY_PARAGRAPHS.map((paragraph) => (
                <p key={paragraph.slice(0, 40)}>{paragraph}</p>
              ))}
            </div>
          </TitleBlock>
        </div>
      </section>

      <section className="py-16 bg-surface-marketing">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid gap-6 md:grid-cols-2">
          <Card className="border-border">
            <CardHeader>
              <CardTitle>Our Vision</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{COMPANY_VISION}</CardContent>
          </Card>
          <Card className="border-border">
            <CardHeader>
              <CardTitle>Our Mission</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{COMPANY_MISSION}</CardContent>
          </Card>
        </div>
      </section>

      {hasProjectPartners() && (
        <section className="py-20 bg-card">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="font-display text-3xl font-semibold text-foreground mb-8">Our Project Partners</h2>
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
