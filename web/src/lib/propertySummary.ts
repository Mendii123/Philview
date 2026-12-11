/** The statuses a listing can have, in the order the summary shows them (mockData `Property.status`). */
export const PROPERTY_SUMMARY_STATUSES = ['Available', 'Reserved', 'Sold'] as const;

/** Total listings and a count per status; a status outside the list is counted in the total only. */
export function propertyStatusCounts(properties: ReadonlyArray<{ status?: string }>) {
  const byStatus = PROPERTY_SUMMARY_STATUSES.map((status) => ({
    status,
    count: properties.filter((p) => p.status === status).length,
  }));
  return { total: properties.length, byStatus };
}
