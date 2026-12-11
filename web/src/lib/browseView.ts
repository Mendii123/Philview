/**
 * The client Browse page's view, kept in the URL as `?view=map` / `?view=lots` (Q87 N3) so a
 * refresh or a shared link returns to it. The grid is the default and carries no parameter.
 *
 * `AppShell` owns the URL: it reads this on the way in and rewrites it with
 * `history.replaceState` (no navigation, so the dashboard is not remounted and its search, sort
 * and selected lot survive). The dashboard itself still never reads the URL.
 */
export type BrowseView = 'grid' | 'map' | 'lots';

export function readBrowseView(search: string): BrowseView {
  const view = new URLSearchParams(search).get('view');
  return view === 'map' || view === 'lots' ? view : 'grid';
}

export function browseViewSearch(view: BrowseView): string {
  return view === 'grid' ? '' : `?view=${view}`;
}
