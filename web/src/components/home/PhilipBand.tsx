'use client';

import { MessageSquare } from 'lucide-react';
import { Button } from '../ui/button';
import { openPhilipChat, type PhilipAccess } from '@/lib/philipChat';

/**
 * Philip on the homepage: a compact band, deliberately secondary to AR (Bench, spec review: Philip
 * is "just for the inquiries"). The wording stays inside §14 -- Philip answers from PMDI's own
 * records and hands anything that needs a decision to a person; he approves nothing.
 *
 * The chat widget mounts for a signed-in client and a signed-out visitor; signed-in staff have no
 * widget, so they get no button (`philipAccessFor`).
 */
export function PhilipBand({ access }: { access: PhilipAccess }) {
  return (
    <section className="border-t bg-card py-14" aria-labelledby="philip-band-title">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center border text-primary-ink" aria-hidden="true">
            <MessageSquare className="h-5 w-5" />
          </span>
          <div>
            <h2 id="philip-band-title" className="font-display text-2xl font-semibold text-foreground">
              Questions? Ask Philip.
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Listings, viewings and your account &mdash; Philip hands anything that needs a decision to a person.
            </p>
          </div>
        </div>
        {access === 'chat' ? (
          <Button variant="outline" className="shrink-0" onClick={() => openPhilipChat()}>
            Try Philip
          </Button>
        ) : (
          <p className="shrink-0 text-sm text-muted-foreground">Customers reach Philip from their portal and the Android app.</p>
        )}
      </div>
    </section>
  );
}
