import type * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/components/ui/utils';

/**
 * An empty state — the survey direction's answer to a bare `<p>No transactions yet.</p>`.
 *
 * ## What it replaces
 *
 * Roughly thirty-five surfaces answered "there is nothing here" with a single muted sentence and
 * nothing else. Each one was *correct* — `dashboardAnalytics.ts` already establishes that an empty
 * series must render as **a sentence rather than bare axes**, because a chart that still draws its
 * frame looks authoritative while saying nothing. That rule is about not faking content, and it
 * still holds. The defect was the opposite one: a lone grey line of text in an otherwise framed
 * panel reads as a page that failed to load rather than a panel that is genuinely empty.
 *
 * ## The device, and why it is not an illustration
 *
 * A **stroked Lucide glyph inside a square hairline tile**, above the sentence. Same vocabulary as
 * `amenityIcons.ts`: line work, never emoji, never a filled pictogram. The tile is square and
 * ruled because every other container in this app is, so an empty panel keeps the drawing's grid
 * instead of opening a hole in it.
 *
 * **The icon is contextual, never the brand mark.** A PhilView logo repeated on thirty-five panels
 * carries no information and turns a wayfinding cue into decoration; a receipt, a calendar or a
 * folder tells the reader *which* thing is missing before they read the line. The glyph is also
 * never the only carrier of meaning — the sentence always says it in words, the same rule the
 * status swatch follows.
 *
 * **No gold.** Gold is `--annotation` and marks a deliberate annotation; an empty panel is not one.
 * Everything here is `--muted-foreground` on the standard ground.
 *
 * ## `compact`
 *
 * Section-level emptiness (a whole page or a card's main body) gets the full block. A list nested
 * *inside* a card that already has its own heading gets `compact`, which drops the tile to a bare
 * glyph on the same line as the text — a full block there would outweigh the card containing it.
 * Reach for `compact` whenever the empty region is smaller than about two lines of the panel.
 *
 * Deliberately **not** used for a combobox's "No customer found." row: that is a popover list item
 * a few pixels tall, and a tile in it would be absurd.
 */
export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  compact = false,
  className,
}: {
  icon: LucideIcon | React.ComponentType<{ className?: string; strokeWidth?: number }>;
  /** The sentence. Says what is missing, in words — never left to the glyph alone. */
  title: React.ReactNode;
  /** Optional second line: what the reader can do about it. Omit when there is nothing to do. */
  hint?: string;
  /** Optional control, e.g. a button that creates the first record. */
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}) {
  if (compact) {
    return (
      <div className={cn('flex items-center gap-2.5 py-2 text-sm text-muted-foreground', className)}>
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span>
          {title}
          {hint ? <span className="text-muted-foreground/80"> {hint}</span> : null}
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-surface px-6 py-10 text-center',
        className
      )}
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-surface border border-border text-muted-foreground">
        <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <p className="text-sm text-foreground">{title}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}
