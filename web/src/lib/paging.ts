/** One page of a list (team QA 2026-10-25: the 217-row furniture table). `page` is 1-based and clamped. */
export function pageOf<T>(items: readonly T[], page: number, size: number) {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (current - 1) * size;
  const rows = items.slice(start, start + size);
  return { rows, page: current, pageCount, from: items.length ? start + 1 : 0, to: start + rows.length };
}
