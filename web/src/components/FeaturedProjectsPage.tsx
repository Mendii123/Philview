'use client';
import { resolvePropertyImage } from '@/lib/propertyImages';
import React, { useEffect, useMemo, useState } from 'react';
import { TAKEN_LISTING_NOTICE, isListingRestricted } from '@/lib/listingAccess';
import { PropertyStatus } from './PropertyStatus';
import { Card, CardContent } from './ui/card';
import { TitleBlock } from '@/components/TitleBlock';
import { EmptyState } from './EmptyState';
import { Building2, SearchX } from 'lucide-react';
import { mockProperties } from './data/mockData';
import {
  fetchProperties,
  filterPropertiesByCategory,
  mapPropertyTypeToCategory,
  type PropertyRecord,
} from '@/lib/properties';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { SignInPromptDialog } from './SignInPromptDialog';

interface FeaturedProjectsPageProps {
  onNavigate: (page: string) => void;
  /** Signed out, opening a project asks to sign in first (team QA batch 6, QF-4). */
  signedIn?: boolean;
}

const DEFAULT_CATEGORIES = [
  'Industrial',
  'Residential',
  'Commercial',
  'Venues & Events',
];

export function FeaturedProjectsPage({ onNavigate, signedIn = true }: FeaturedProjectsPageProps) {
  const [signInFor, setSignInFor] = useState<string | null>(null);
  const openListing = (property: PropertyRecord) => (signedIn ? onNavigate(`property/${property.id}`) : setSignInFor(property.name));
  // Starts empty, like PropertiesPage (Q56): the mock listings were shown as real until Firestore
  // answered, and since QF-4 they were clickable. They stay only as the fallback when loading fails.
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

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
        if (isMounted) setProperties(mockProperties);
      }
    };
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  const categories = useMemo(() => {
    const derived = new Set<string>();
    properties.forEach((property) => {
      const category = mapPropertyTypeToCategory(property.type);
      if (category) {
        derived.add(category);
      }
    });
    return derived.size > 0 ? Array.from(derived) : DEFAULT_CATEGORIES;
  }, [properties]);

  const visibleProperties = useMemo(
    () => filterPropertiesByCategory(properties, selectedCategory),
    [properties, selectedCategory]
  );

  const handleCategoryClick = (category: string) => {
    setSelectedCategory((current) => (current === category ? null : category));
  };

  return (
    <div className="flex flex-1 flex-col bg-surface-marketing">
      <div className="flex-1">
      <section className="bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 md:py-24">
          <TitleBlock eyebrow="Our Portfolio" heading="Featured Projects">
            <p className="text-lg text-muted-foreground">Discover our premier developments.</p>
          </TitleBlock>
          <div className="flex flex-wrap gap-3 mt-12">
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              aria-pressed={selectedCategory === null}
              className={`rounded-control border px-5 py-2 text-sm font-medium transition-colors ${
                selectedCategory === null
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border text-foreground hover:border-primary'
              }`}
            >
              All
            </button>
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => handleCategoryClick(category)}
                aria-pressed={selectedCategory === category}
                className={`rounded-control border px-5 py-2 text-sm font-medium transition-colors ${
                  selectedCategory === category
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-foreground hover:border-primary'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-3xl font-semibold text-foreground mb-6">Properties</h2>
          {properties.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No properties available yet."
              hint="New listings appear here as they are published."
            />
          ) : visibleProperties.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No properties match this category yet."
              hint="Pick another category to see what else is available."
            />
          ) : (
            <div className="grid gap-4">
              {visibleProperties.map((property) => (
                <Card
                  key={property.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open ${property.name}`}
                  onClick={() => openListing(property)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openListing(property); } }}
                  className="border-border overflow-hidden cursor-pointer transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="grid gap-0 md:grid-cols-[240px_1fr]">
                    <ImageWithFallback
                      src={resolvePropertyImage(property.type, property.image, property.images)}
                      alt={property.name}
                      className="h-40 w-full object-cover md:h-full"
                    />
                    <CardContent className="p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                      <div>
                        <p className="text-lg font-semibold text-foreground">{property.name}</p>
                        <p className="text-sm text-muted-foreground">{isListingRestricted(property) ? TAKEN_LISTING_NOTICE : property.location}</p>
                      </div>
                      <PropertyStatus status={property.status} className="shrink-0" />
                    </CardContent>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </section>

      </div>
      <SignInPromptDialog name={signInFor} onClose={() => setSignInFor(null)} onNavigate={onNavigate} />
    </div>
  );
}
