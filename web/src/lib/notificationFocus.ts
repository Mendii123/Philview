/**
 * Which record a just-clicked notification is about, handed from the bell to the page it opens.
 *
 * Dashboards never read the URL (DEVELOPER_GUIDE.md, Auth & Orchestration), so a deep link cannot be a query
 * string a dashboard parses. Instead the bell sets this right before it navigates, and the target
 * page TAKES it once on mount -- the same module-level handoff shape as `openPhilipChat`. Keyed by
 * notification type so a page only ever consumes a focus meant for it; an id the page cannot find
 * (a deleted record) simply highlights nothing.
 */
type Focus = { type: string; id: string };

let pending: Focus | null = null;

export function setNotificationFocus(focus: Focus | null): void {
  pending = focus;
}

export function takeNotificationFocus(type: string): string | null {
  if (!pending || pending.type !== type) return null;
  const { id } = pending;
  pending = null;
  return id;
}
