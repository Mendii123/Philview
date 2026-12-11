import React from 'react';

/**
 * Respondent feedback 2026-10-27 (item 8, Mark Jayson Diaz): the landing page should say what PHILVIEW
 * is, its key features and how it helps buyers. The hero stays one line (Bench, 2026-09-28: "too
 * wordy"); this is a short block right under it, before the AR showcase and the full feature grid.
 * Every claim here is a feature that exists today on the website or the Android app.
 */
const HELPS = [
  {
    title: 'See before you visit',
    body: '3D models of the houses on the website, and the house in augmented reality in your own space with the Android app.',
  },
  {
    title: 'Get answers quickly',
    body: 'Philip, the assistant, answers from the listings and the estate plan, and hands you to the right Philstar team when you want a person.',
  },
  {
    title: 'Know where you stand',
    body: 'Book viewings, follow your inquiries, and see your balance, payment schedule and quotations in one portal.',
  },
] as const;

export function WhatIsPhilview() {
  return (
    <section aria-labelledby="what-is-philview" className="border-b border-border bg-card py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs uppercase tracking-[0.25em] text-annotation-ink">About PHILVIEW</p>
          <h2 id="what-is-philview" className="mt-2 font-display text-3xl font-semibold text-foreground">What is PHILVIEW?</h2>
          <p className="mt-4 text-base text-muted-foreground">
            PHILVIEW is Philstar Marketing &amp; Development Inc.&apos;s property platform: a website and an Android app for
            exploring the houses and lots of Malolos Heights Estate, from first look to your last payment. Staff at Philstar
            handle every booking, quotation and payment record; the platform keeps you informed along the way.
          </p>
        </div>
        <ul className="mt-10 grid gap-6 md:grid-cols-3">
          {HELPS.map((item) => (
            <li key={item.title} className="border-t-2 border-annotation pt-4">
              <h3 className="text-lg font-semibold text-foreground">{item.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
