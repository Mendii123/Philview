/**
 * QA #5 (Bench, 2026-10-01): a long list on a staff dashboard's home shows FOUR rows, then a
 * "Show all (N)" / "Show fewer" toggle that expands it in place.
 *
 * The slicing is here, pure, so the node-environment suite pins it; `ExpandableList.tsx` renders it.
 * It caps at RENDER time only -- the lists themselves (`buildRecentActivityItems()` is uncapped since
 * 2026-10-21 and paged by `PagedList.tsx`) are unchanged, and nothing is paginated in a Firestore query, per the sort-and-cap-in-
 * JavaScript convention.
 */
export const DASHBOARD_PREVIEW_ROWS = 4;

export interface PreviewSlice<T> {
  /** The rows to render. */
  visible: T[];
  total: number;
  /** Rows the collapsed list is not showing; 0 when expanded or when everything fits. */
  hiddenCount: number;
  /** Whether a toggle is worth offering at all -- false when every row already fits. */
  collapsible: boolean;
}

export function previewSlice<T>(
  items: readonly T[],
  expanded: boolean,
  limit: number = DASHBOARD_PREVIEW_ROWS
): PreviewSlice<T> {
  const total = items.length;
  // A non-finite limit means "show everything" -- how a typed search opts out of the cap.
  const cap = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : total;
  const collapsible = total > cap;
  const visible = collapsible && !expanded ? items.slice(0, cap) : items.slice();
  return { visible, total, hiddenCount: total - visible.length, collapsible };
}

/** Rows per page on a paged list (mock defense 2026-10-21: "page navigation for recent activities"). */
export const PAGE_SIZE = 8;

/** One page of `items`, with the page clamped into range so a shrinking list never shows an empty page. */
export function pageSlice<T>(items: readonly T[], page: number, size: number = PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Math.floor(page)), pageCount);
  return { visible: items.slice((current - 1) * size, current * size), page: current, pageCount };
}
