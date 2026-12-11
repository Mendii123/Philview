import type { ReactNode } from 'react';

/**
 * The survey direction's **title block** — the recurring header motif from the approved canvas.
 *
 * ## What a title block is, and why it is the right motif here
 *
 * On a real subdivision plan every sheet carries a ruled title block: the sheet's subject, the
 * body it belongs to, and its identifying metadata, boxed off from the drawing by hairlines. It
 * is the one device that makes a set of sheets read as one document. The direction's premise is
 * that Philview's identity comes from the plat PMDI already owns rather than from a palette, so
 * this is the motif that carries it across pages that have no drawing on them at all.
 *
 * ## Why this is a component and not a class recipe
 *
 * Eight public pages already had the same three lines by hand — an uppercase tracked gold eyebrow
 * over a `font-display` `h1` — reached by copy-paste, with `text-sm` here and `text-xs` there and
 * `tracking-[0.25em]` on one of them against `[0.3em]` on the rest. That is exactly the shape the
 * status badge was in before `PropertyStatus`: one idea, N transcriptions, drifting slowly. The
 * component makes the eyebrow's size, tracking, colour and the rule beneath it a single decision.
 *
 * ## The rule is the part that was missing
 *
 * The eyebrow and heading existed; what made them a floating heading rather than a title block was
 * the absence of a boundary. The `border-b` here is the hairline that closes the block, and it
 * routes through `--rule-width` / `--border` like every other rule in the app, so it moves with
 * them.
 *
 * **This is not the gold annotation rule.** `h-[3px] w-10 bg-annotation` is a different mark with
 * a different job — a deliberate flag on one heading (the landing hero, the portal panel) — and
 * it stays where it is. Gold remains annotation; this rule is structure.
 *
 * ## `meta` is for a fact, never for filler
 *
 * The right-hand cell is where a real sheet puts its number, revision and date. Pass `meta` only
 * when the page genuinely has such a fact — a document version, a last-updated date, a count that
 * means something. Inventing one to fill the cell is the "data slop" this direction is meant to
 * remove, so the cell simply does not render when there is nothing true to put in it. It is set
 * in mono because it is a figure, by the same rule that governs every block/lot/area/price in the
 * app.
 */
export function TitleBlock({
  eyebrow,
  heading,
  meta,
  children,
  className = '',
}: {
  eyebrow: string;
  heading: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`border-b pb-5 ${className}`.trim()}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 space-y-3">
          <p className="text-sm uppercase tracking-[0.3em] text-annotation-ink">{eyebrow}</p>
          <h1 className="font-display text-4xl md:text-5xl font-semibold text-foreground">
            {heading}
          </h1>
        </div>
        {meta ? (
          <p className="figure shrink-0 text-xs uppercase tracking-[0.08em] text-muted-foreground">
            {meta}
          </p>
        ) : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  );
}
