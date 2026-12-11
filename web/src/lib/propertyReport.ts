import { lotLabel } from './lotGeometry';
import { lotTotalPrice } from './lotPricing';
import { MALOLOS_HEIGHTS_LOCATION } from './propertyTypes';

/**
 * Houses and lots as one list of listings (team QA, 2026-10-30). A lot carrying a house is that
 * house's listing, so it is never counted twice. Pure, for `PropertySummary` and the Property Report.
 */

type HouseInput = { id: string; name: string; location: string; type: string; price: number; status?: string };
type LotInput = {
  id: string;
  block: number | null;
  number: string;
  areaSqm: number | null;
  pricePerSqm: number | null;
  status: string;
  propertyId: string | null;
  updatedAt?: unknown;
};
type ScheduleInput = { propertyId?: string; startDate?: Date; createdAt?: Date };

export type ListingRow = {
  id: string;
  name: string;
  location: string;
  type: string;
  /** Null for a lot with no recorded area. */
  price: number | null;
  status: string;
  /** The year it sold, from its payment schedule (a lot: its last status change). Null if unknown. */
  soldYear: number | null;
};

export const REPORT_FILTERS = ['All listings', 'Available', 'Reserved', 'Sold'] as const;
export type ReportFilter = (typeof REPORT_FILTERS)[number];
export const ALL_YEARS = 'All years';

/** Lots with no house on them. A link to a deleted house counts as no house. */
export function lotsWithoutHouse<T extends { propertyId: string | null; status: string }>(lots: readonly T[], houses: ReadonlyArray<{ id: string }>): T[] {
  return lots.filter((lot) => lot.status !== 'not-available' && !houses.some((house) => house.id === lot.propertyId));
}

const lotStatusWord = (status: string) => status.charAt(0).toUpperCase() + status.slice(1);

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (typeof value === 'string') return new Date(value);
  const stamp = value as { toDate?: () => Date } | null | undefined;
  return typeof stamp?.toDate === 'function' ? stamp.toDate() : null;
}

function yearOf(value: unknown): number | null {
  const date = asDate(value);
  return date && !Number.isNaN(date.getTime()) ? date.getFullYear() : null;
}

export function listingRows(houses: readonly HouseInput[], lots: readonly LotInput[], schedules: readonly ScheduleInput[]): ListingRow[] {
  const houseRows = houses.map((house): ListingRow => {
    const schedule = schedules.find((entry) => entry.propertyId === house.id);
    return {
      id: house.id,
      name: house.name,
      location: house.location,
      type: house.type,
      price: house.price,
      status: house.status ?? 'Available',
      soldYear: house.status === 'Sold' && schedule ? yearOf(schedule.startDate ?? schedule.createdAt) : null,
    };
  });
  const lotRows = lotsWithoutHouse(lots, houses).map((lot): ListingRow => ({
    id: lot.id,
    name: lotLabel(lot),
    location: MALOLOS_HEIGHTS_LOCATION,
    type: 'Lot Only',
    price: lotTotalPrice(lot),
    status: lotStatusWord(lot.status),
    soldYear: lot.status === 'sold' ? yearOf(lot.updatedAt) : null,
  }));
  return [...houseRows, ...lotRows];
}

export function filterListings(rows: readonly ListingRow[], filter: ReportFilter, year: string): ListingRow[] {
  if (filter === 'All listings') return [...rows];
  const matching = rows.filter((row) => row.status === filter);
  return filter === 'Sold' && year !== ALL_YEARS ? matching.filter((row) => String(row.soldYear) === year) : matching;
}

/** Newest first, for the report's year choice. */
export function soldYears(rows: readonly ListingRow[]): string[] {
  const years = rows.filter((row) => row.status === 'Sold' && row.soldYear !== null).map((row) => row.soldYear as number);
  return [...new Set(years)].sort((a, b) => b - a).map(String);
}

export const reportTotal = (rows: readonly ListingRow[]): number => rows.reduce((sum, row) => sum + (row.price ?? 0), 0);
