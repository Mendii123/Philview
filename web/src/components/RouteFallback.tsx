'use client';

/**
 * The placeholder every code-split route shows while its chunk downloads.
 *
 * `AppShell` used to import all six staff dashboards plus every marketing page statically, so a
 * single ~1.4 MiB chunk shipped to every anonymous visitor of the public site. Each of those is now
 * a `next/dynamic` import, and this is what stands in for one for the few hundred milliseconds its
 * chunk is in flight.
 *
 * It is deliberately a sized, quiet block rather than a spinner: the height reserves roughly the
 * space the real page occupies, so swapping the real component in does not shift the layout under a
 * reader who has already started scrolling. `bg-surface-marketing` (never a hardcoded cream) keeps
 * it correct in dark mode -- see the dark-mode rule in DEVELOPER_GUIDE.md.
 */
export function RouteFallback() {
  return (
    <div
      className="min-h-[60vh] bg-surface-marketing"
      role="status"
      aria-label="Loading"
      aria-busy="true"
    >
      <div className="mx-auto max-w-6xl px-4 py-16">
        <div className="h-3 w-24 bg-border" />
        <div className="mt-6 h-8 w-2/3 max-w-md bg-border/70" />
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-40 border border-border bg-card" />
          ))}
        </div>
      </div>
    </div>
  );
}
