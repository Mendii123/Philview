import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/firebaseClient', () => ({ db: {} }));

import { getPathForPage, getRouteInfo } from '@/lib/appRoutes';
import { pageTitle } from '@/lib/pageTitles';
import { getNotificationTargetPage } from '@/lib/notificationTargets';
import { mapInteriorRequestDoc, propertyIdFromInteriorDocId } from '@/lib/interiorRequests';
import type { User } from '@/types/user';

const client: User = { id: 'u1', name: 'Maria', email: 'm@x.com', role: 'client' };

describe('My Interior Requests (Bench, 2026-10-03: approved requests must be viewable)', () => {
  it('has its own client page at /client/interiors', () => {
    expect(getPathForPage('interiors', client)).toBe('/client/interiors');
    expect(getRouteInfo('/client/interiors')).toEqual({ scope: 'role', role: 'client', page: 'interiors' });
    expect(pageTitle(getRouteInfo('/client/interiors'))).toBe('My Interior Requests · Philview');
  });

  it("a customer's interior notice now opens it; it used to open nothing", () => {
    expect(getNotificationTargetPage('interior_request', 'client')).toBe('interiors');
    expect(getNotificationTargetPage('interior_request', 'director')).toBe('interior-approvals');
  });

  it('the other targets are unchanged', () => {
    expect(getNotificationTargetPage('document_request', 'accountant')).toBe('documents');
    expect(getNotificationTargetPage('document_request', 'client')).toBe('documents');
    expect(getNotificationTargetPage('interior_request', 'broker')).toBeNull();
  });
});

describe('interior request records', () => {
  it('reads the property id from the {userId}_{propertyId} doc id, preferring the stored field', () => {
    expect(propertyIdFromInteriorDocId('u1_p9', 'u1')).toBe('p9');
    expect(propertyIdFromInteriorDocId('u1_p9', 'u1', 'stored')).toBe('stored');
    expect(propertyIdFromInteriorDocId('other_p9', 'u1')).toBe('');
  });

  it('maps a document, splitting the per-floor summary into lines', () => {
    const record = mapInteriorRequestDoc(
      {
        id: 'u1_p9',
        data: () => ({
          userId: 'u1',
          propertyName: 'Le Top House',
          status: 'Approved',
          details: 'Floor 1: Bachelor Dresser — 1 item\nFloor 2: Bed — 1 item',
          staffNote: 'Looks good',
          respondedByName: 'Director',
        }),
      },
      'u1'
    );
    expect(record).toMatchObject({
      id: 'u1_p9',
      propertyId: 'p9',
      propertyName: 'Le Top House',
      status: 'Approved',
      floorLines: ['Floor 1: Bachelor Dresser — 1 item', 'Floor 2: Bed — 1 item'],
      staffNote: 'Looks good',
    });
  });

  it('an unknown status reads as Pending, never as Approved', () => {
    const record = mapInteriorRequestDoc({ id: 'u1_p9', data: () => ({ status: 'weird' }) }, 'u1');
    expect(record.status).toBe('Pending');
    expect(record.floorLines).toEqual([]);
  });
});
