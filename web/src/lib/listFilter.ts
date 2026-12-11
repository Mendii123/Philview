/**
 * Search and filter for a staff list (team QA 2026-10-27, QC-1..QC-6: the Director's Appointments,
 * Property Records, Interior Requests, Earlier Requests and Staff Directory had no search, filter or
 * pages). Pure, so the node-environment suite pins it; `SearchablePagedList.tsx` renders it.
 */

/** The value a filter holds when it filters nothing. */
export const ALL = 'all';

export interface ListFilterSpec<T> {
  /** What the filter is over, for its "All ..." option and its label: "statuses", "roles". */
  label: string;
  /** The values offered, in the order shown. */
  options: readonly string[];
  /** The value a row carries for this filter. */
  get: (item: T) => string;
}

/** Every word of the query must appear somewhere in the row's text, case-insensitively. */
export function matchesSearch(text: string, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = text.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

export function filterList<T>(
  items: readonly T[],
  query: string,
  getText: (item: T) => string,
  filters: readonly ListFilterSpec<T>[] = [],
  selected: readonly string[] = [],
): T[] {
  return items.filter(
    (item) =>
      matchesSearch(getText(item), query) &&
      filters.every((filter, index) => {
        const value = selected[index] ?? ALL;
        return value === ALL || filter.get(item) === value;
      }),
  );
}

/**
 * Staff in rank order (QC-1, Bench: "group by role"): the Owner's directors first, then the
 * accountant, broker and marketing desks. A role outside the list sorts last rather than vanishing.
 */
export const STAFF_ROLE_ORDER = ['owner', 'director', 'accountant', 'broker', 'marketing'] as const;

const roleRank = (role: string) => {
  const rank = (STAFF_ROLE_ORDER as readonly string[]).indexOf(role);
  return rank === -1 ? STAFF_ROLE_ORDER.length : rank;
};

/** Role rank, then active before archived, then name A-Z. Never mutates the input. */
export function sortStaffByRole<T extends { role: string; name: string; archived?: boolean }>(staff: readonly T[]): T[] {
  return [...staff].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      Number(Boolean(left.archived)) - Number(Boolean(right.archived)) ||
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }),
  );
}

/** "broker" -> "Brokers": the heading over one role's section. */
export function roleSectionTitle(role: string): string {
  const titles: Record<string, string> = {
    owner: 'Owners',
    director: 'Directors',
    accountant: 'Accountants',
    broker: 'Brokers',
    marketing: 'Marketing coordinators',
  };
  return titles[role] ?? 'Other staff';
}
