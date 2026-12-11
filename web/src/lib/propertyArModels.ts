/**
 * The 3D model slots a property has: `whole` plus `floor_1..floor_N` for its stories (the keys the
 * New Property form uploads to `properties/{id}/ar/`), plus any slot the record already carries, so
 * editing never hides a model. Team QA 2026-10-19: the accountant must be able to replace a slot
 * whose file was wrong (Floor 1's model uploaded as Floor 2) without re-creating the property.
 */
export function propertyArVariantKeys(stories: unknown, existing?: Record<string, unknown>): string[] {
  const count = Math.max(1, Math.floor(Number(stories) || 1));
  const floors = Array.from({ length: count }, (_, idx) => `floor_${idx + 1}`);
  const extra = Object.keys(existing ?? {}).filter((key) => key !== 'whole' && !floors.includes(key)).sort();
  return ['whole', ...floors, ...extra];
}

/** "Whole", "Floor 2"; any other key as stored. */
export function arVariantLabel(key: string): string {
  if (key === 'whole') return 'Whole';
  const floor = /^floor_(\d+)$/.exec(key);
  return floor ? `Floor ${floor[1]}` : key;
}
