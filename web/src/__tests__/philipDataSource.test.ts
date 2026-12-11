import { describe, it, expect } from 'vitest';
import { createAdminDataSource, mapCatalogueDoc, mapLotDoc, mapScheduleDoc, type DbLike } from '@/lib/philip/dataSource';
import { FIXTURE_UID, fixtureData } from './helpers/fakePhilipData';

/**
 * The Admin SDK ignores firestore.rules, so the data source IS the access control for Philip
 * (Philip Grounded Core Plan, "Safety of bypassing rules").
 */
describe('PhilipDataSource (Admin implementation)', () => {
  it('reads the catalogue and lots through field masks that exclude embeddings, images and coordinates', async () => {
    const selects: string[][] = [];
    const db: DbLike = {
      collection: (name: string) => {
        const query = {
          where: () => query,
          select: (...fields: string[]) => {
            selects.push([name, ...fields]);
            return query;
          },
          get: async () => ({ docs: [{ id: 'x', data: () => ({ name: 'X', imageEmbedding: [1], coordinates: { lat: 1, lng: 2 } }) }] }),
          doc: () => ({ get: async () => ({ id: 'x', exists: false, data: () => undefined }) }),
        };
        return query;
      },
    };
    const data = createAdminDataSource(db);
    const catalogue = await data.getCatalogue();
    await data.getLots();
    expect(selects.find((s) => s[0] === 'properties')).not.toContain('imageEmbedding');
    expect(selects.find((s) => s[0] === 'properties')).not.toContain('images');
    expect(selects.find((s) => s[0] === 'properties')).not.toContain('coordinates');
    expect(selects.find((s) => s[0] === 'lots')).not.toContain('shape');
    expect(Object.keys(catalogue[0])).not.toContain('imageEmbedding');
  });

  it('filters every private query by the uid it is given, single-field equality, and never writes', async () => {
    const { data, db } = fixtureData();
    await Promise.all([
      data.getBalance(FIXTURE_UID),
      data.getPaymentSchedules(FIXTURE_UID),
      data.getAppointments(FIXTURE_UID),
      data.getInquiries(FIXTURE_UID),
      data.getDocumentRequests(FIXTURE_UID),
      data.getQuotations(FIXTURE_UID),
      data.getPurchaseProgress(FIXTURE_UID),
    ]);
    expect(db.writeAttempts).toEqual([]);
    // Another uid sees nothing of this customer's.
    expect(await data.getAppointments('someone-else')).toEqual([]);
    expect(await data.getQuotations('someone-else')).toEqual([]);
    expect((await data.getBalance('someone-else')).source).toBe('none');
  });

  it('reads the balance from accountBalances (the live source), falling back to legacy users fields flagged as such', async () => {
    const { data } = fixtureData();
    const live = await data.getBalance(FIXTURE_UID);
    expect(live.source).toBe('accountBalances');
    expect(live.record).toMatchObject({ totalDue: 12_275_917.13, monthlyDue: 104_033.2, availableBalance: 2_448_066.4 });

    const legacyDb: DbLike = {
      collection: (name: string) => {
        const query = { where: () => query, select: () => query, get: async () => ({ docs: [] }), doc: (id: string) => ({
          get: async () => (name === 'users' ? { id, exists: true, data: () => ({ available: 1234 }) } : { id, exists: false, data: () => undefined }),
        }) };
        return query;
      },
    };
    const legacy = await createAdminDataSource(legacyDb).getBalance('u1');
    expect(legacy.source).toBe('legacy');
    expect(legacy.record.availableBalance).toBe(1234);
  });

  it('maps documents defensively', () => {
    expect(mapLotDoc('l', { status: 'weird', block: 'x', number: 12 })).toMatchObject({ status: 'not-available', block: null, number: '12' });
    expect(mapCatalogueDoc('p', { name: ' Villa ', price: '12' })).toMatchObject({ name: 'Villa', price: undefined, specsVerified: false });
    const schedule = mapScheduleDoc('s', {
      payments: [
        { periodNumber: 2, totalPayment: 10, status: 'pending', dueDate: '2026-12-05' },
        { periodNumber: 1, totalPayment: 10, status: 'paid', dueDate: '2026-11-05' },
      ],
    });
    expect(schedule.nextDue).toMatchObject({ periodNumber: 2, dueDateIso: '2026-12-05' });
    expect(schedule.paidPeriods).toBe(1);
  });
});
