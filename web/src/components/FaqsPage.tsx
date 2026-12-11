'use client';

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { TitleBlock } from '@/components/TitleBlock';
import { Input } from './ui/input';
import { FAQ_ITEMS, faqMatchesQuery } from '@/lib/knowledgeBase';

// FAQ content and search matching now live in src/lib/knowledgeBase.ts so this
// page and Philip's chat knowledge context share one source of truth.
// Re-exported here for existing importers (e.g. faqSearch.test.ts).
export { faqMatchesQuery } from '@/lib/knowledgeBase';
export type { FaqAnswerBlock, FaqItem } from '@/lib/knowledgeBase';

interface FaqsPageProps {
  onNavigate: (page: string) => void;
}

export function FaqsPage({ onNavigate }: FaqsPageProps) {
  const [openItems, setOpenItems] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [lastSearchQuery, setLastSearchQuery] = useState('');

  if (searchQuery !== lastSearchQuery) {
    setLastSearchQuery(searchQuery);
    const q = searchQuery.trim();
    if (!q) {
      setOpenItems(new Set());
    } else {
      const matchedIds = FAQ_ITEMS.filter((item) => faqMatchesQuery(item, q)).map((item) => item.id);
      setOpenItems(new Set(matchedIds));
    }
  }

  const filteredItems = FAQ_ITEMS.filter((item) => faqMatchesQuery(item, searchQuery));

  const toggleItem = (id: string) => {
    setOpenItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <div className="flex flex-1 flex-col bg-surface-marketing">
      <div className="flex-1">
      <section className="bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 md:py-24">
          <TitleBlock eyebrow="Support" heading="FAQs" meta={
            searchQuery.trim()
              ? `${filteredItems.length} of ${FAQ_ITEMS.length} questions`
              : `${FAQ_ITEMS.length} questions`
          }>
            <p className="text-base text-muted-foreground">
              Find answers to common questions about PMDI properties, appointments, and services.
            </p>
          </TitleBlock>
          <button
            type="button"
            className="mt-6 text-sm text-foreground underline"
            onClick={() => onNavigate('contact')}
          >
            Contact us for immediate assistance
          </button>
        </div>
      </section>

      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <Input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search FAQs..."
              aria-label="Search FAQs"
              className="max-w-md"
            />
          </div>
          {filteredItems.length === 0 ? (
            <div className="rounded-surface border border-border bg-card px-5 py-8 text-center">
              <p className="text-sm text-muted-foreground">
                No FAQs match &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
              <button
                type="button"
                className="mt-2 text-sm text-foreground underline"
                onClick={() => onNavigate('contact')}
              >
                Contact us for help
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredItems.map((item) => {
              const isOpen = openItems.has(item.id);
              const contentId = `faq-panel-${item.id}`;
              return (
                <div
                  key={item.id}
                  className="rounded-surface border border-border bg-card"
                >
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                    aria-expanded={isOpen}
                    aria-controls={contentId}
                    onClick={() => toggleItem(item.id)}
                  >
                    <span className="text-base font-semibold text-foreground">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`h-5 w-5 text-foreground transition-transform duration-300 ${
                        isOpen ? 'rotate-180' : 'rotate-0'
                      }`}
                    />
                  </button>
                  <div
                    id={contentId}
                    className={`grid transition-all duration-300 ease-in-out ${
                      isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden px-5 pb-5">
                      <div className="border-t border-border pt-4" />
                      <div className="space-y-3 text-sm text-muted-foreground">
                        {item.answer.map((block, index) => {
                          if (block.type === 'p') {
                            return <p key={index}>{block.text}</p>;
                          }
                          return (
                            <ul key={index} className="list-disc space-y-2 pl-5">
                              {block.items.map((entry, itemIndex) => (
                                <li key={itemIndex} className="leading-relaxed">
                                  {entry.label ? (
                                    <span className="font-medium text-foreground">
                                      {entry.label}{' '}
                                    </span>
                                  ) : null}
                                  {entry.url ? (
                                    <a
                                      href={entry.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-primary-ink underline hover:text-primary-ink/80"
                                    >
                                      {entry.text}
                                    </a>
                                  ) : (
                                    <span>{entry.text}</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      </section>
      </div>
    </div>
  );
}
