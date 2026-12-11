// Test helpers for Philip's core (src/lib/philip): a data source over the evaluation fixture, a
// recording fake, and builders. Not a test file itself (no `.test.` in the name).
import fixtureJson from '../../../eval/philip/fixture.json';
import { createFixtureFirestore, type FixtureFirestore } from '../../../scripts/philip/harness/fixtureFirebase';
import type { PhilipFixture } from '../../../scripts/philip/graders.mjs';
import { buildPhilipContext, type PhilipContext } from '@/lib/philip/context';
import {
  createAdminDataSource,
  type CatalogueProperty,
  type LotRow,
  type PhilipDataSource,
} from '@/lib/philip/dataSource';
import { loadPublicFacts, type PublicFacts } from '@/lib/philip/facts';
import type { ChatTurn } from '@/lib/philip/history';
import type { IdentityResult } from '@/lib/philip/identity';
import { createPhilipRuntime } from '@/lib/philip/runtime';

export const fixture = fixtureJson as unknown as PhilipFixture;
export const FIXTURE_UID = fixture.customer.uid;

export function fixtureData(): { db: FixtureFirestore; data: PhilipDataSource } {
  const db = createFixtureFirestore(fixture);
  return { db, data: createAdminDataSource(db) };
}

export const verified = (overrides: Partial<{ uid: string; archived: boolean }> = {}): IdentityResult => ({
  status: 'verified',
  user: { uid: overrides.uid ?? FIXTURE_UID, role: 'client', name: 'Ana Fixture', email: 'ana@example.invalid', archived: overrides.archived ?? false },
});

export async function fixturePublicFacts(data?: PhilipDataSource): Promise<PublicFacts> {
  return loadPublicFacts(data ?? fixtureData().data, { coldWaitUntilMs: Date.now() + 5_000, runtime: createPhilipRuntime() });
}

/** The Facts the routes would build for this message, over the evaluation fixture. */
export async function fixtureContext(
  message: string,
  options: { history?: ChatTurn[]; identity?: IdentityResult; data?: PhilipDataSource; publicFacts?: PublicFacts; now?: Date; photoMatch?: unknown } = {}
): Promise<PhilipContext> {
  const data = options.data ?? fixtureData().data;
  return buildPhilipContext({
    data,
    publicFacts: options.publicFacts ?? (await fixturePublicFacts(data)),
    identity: options.identity ?? { status: 'none' },
    message,
    history: options.history ?? [],
    now: options.now ?? new Date('2026-10-02T03:00:00Z'),
    photoMatch: options.photoMatch,
  });
}

export function makeProperty(overrides: Partial<CatalogueProperty> & { id: string; name: string }): CatalogueProperty {
  return { features: [], nearbyPlaces: [], specsVerified: false, status: 'Available', ...overrides };
}

export function makeLot(overrides: Partial<LotRow> & { id: string }): LotRow {
  return { block: 8, number: '1', areaSqm: 200, status: 'available', pricePerSqm: null, propertyId: null, ...overrides };
}

/** A data source whose every method is recorded; unset methods return empty results. */
export function recordingDataSource(overrides: Partial<PhilipDataSource> = {}): { data: PhilipDataSource; calls: string[] } {
  const calls: string[] = [];
  const wrap = <K extends keyof PhilipDataSource>(name: K, fallback: PhilipDataSource[K]): PhilipDataSource[K] => {
    const impl = (overrides[name] ?? fallback) as (...args: unknown[]) => Promise<unknown>;
    return ((...args: unknown[]) => {
      calls.push(`${String(name)}(${args.map(String).join(',')})`);
      return impl(...args);
    }) as PhilipDataSource[K];
  };
  const data: PhilipDataSource = {
    getCatalogue: wrap('getCatalogue', async () => []),
    getLots: wrap('getLots', async () => []),
    getVenues: wrap('getVenues', async () => []),
    getBalance: wrap('getBalance', async (uid: string) => ({
      record: { customerId: uid, availableBalance: 0, reservedAmount: 0, totalPaid: 0, totalDue: 0, monthlyDue: 0 },
      source: 'none' as const,
    })),
    getPaymentSchedules: wrap('getPaymentSchedules', async () => []),
    getAppointments: wrap('getAppointments', async () => []),
    getInquiries: wrap('getInquiries', async () => []),
    getDocumentRequests: wrap('getDocumentRequests', async () => []),
    getQuotations: wrap('getQuotations', async () => []),
    getPurchaseProgress: wrap('getPurchaseProgress', async () => []),
  };
  return { data, calls };
}
