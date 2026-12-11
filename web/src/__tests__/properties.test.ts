import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(),
  query: vi.fn(),
}));

vi.mock('@/lib/firebaseClient', () => ({ db: {} }));

import { filterPropertiesByCategory, mapPropertyTypeToCategory, type PropertyRecord } from '@/lib/properties';

const buildProperty = (overrides: Partial<PropertyRecord> = {}): PropertyRecord => ({
  id: 'p1',
  name: 'Test Property',
  location: 'Bulacan',
  coordinates: { lat: 0, lng: 0 },
  price: 1000000,
  type: 'Residential',
  status: 'Available',
  description: '',
  image: '',
  features: [],
  ...overrides,
});

describe('mapPropertyTypeToCategory', () => {
  it('maps industrial types', () => {
    expect(mapPropertyTypeToCategory('Industrial Lot')).toBe('Industrial');
  });

  it('maps commercial types', () => {
    expect(mapPropertyTypeToCategory('Commercial Space')).toBe('Commercial');
  });

  it('maps venue/event types', () => {
    expect(mapPropertyTypeToCategory('Events Venue')).toBe('Venues & Events');
    expect(mapPropertyTypeToCategory('Venue Hall')).toBe('Venues & Events');
  });

  it('defaults unknown or missing types to Residential', () => {
    expect(mapPropertyTypeToCategory('House and Lot')).toBe('Residential');
    expect(mapPropertyTypeToCategory(undefined)).toBe('Residential');
  });
});

describe('filterPropertiesByCategory', () => {
  const properties: PropertyRecord[] = [
    buildProperty({ id: 'p1', type: 'Industrial Lot' }),
    buildProperty({ id: 'p2', type: 'Commercial Space' }),
    buildProperty({ id: 'p3', type: 'Residential Lot' }),
    buildProperty({ id: 'p4', type: 'Events Venue' }),
  ];

  it('returns all properties when category is null', () => {
    expect(filterPropertiesByCategory(properties, null)).toEqual(properties);
  });

  it('returns only properties matching the selected category', () => {
    const result = filterPropertiesByCategory(properties, 'Commercial');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('p2');
  });

  it('returns an empty array when no properties match the category', () => {
    const result = filterPropertiesByCategory(properties, 'Nonexistent');
    expect(result).toEqual([]);
  });
});
