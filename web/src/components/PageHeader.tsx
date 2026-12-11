import type { ReactNode } from 'react';

/**
 * The header every signed-in page renders (2026-09-26 UI audit, S3): pages had an eyebrow + title,
 * or a title + subtitle, or a bare `h1`, at different sizes and spacings. This is `TitleBlock`'s
 * vocabulary at dashboard scale -- gold-ink eyebrow, display-face `h1`, one line of purpose, the
 * page's own actions on the right -- closed by the hairline rule that makes it a title block.
 *
 * Exactly one per page, and it owns the page's only `h1`.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className = '',
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 border-b pb-5 ${className}`.trim()}>
      <div className="min-w-0 space-y-2">
        {eyebrow ? (
          <p className="text-xs uppercase tracking-[0.25em] text-annotation-ink">{eyebrow}</p>
        ) : null}
        <h1 className="font-display text-3xl font-semibold text-foreground">{title}</h1>
        {description ? <p className="max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
