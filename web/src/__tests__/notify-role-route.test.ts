import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Hoist stable mock refs so vi.mock factories can close over them ──────────
const { users, appointments, batchSets, commitState } = vi.hoisted(() => ({
  users: {} as Record<string, { role: string; archived?: boolean }>,
  appointments: {} as Record<string, { userId: string; department?: string }>,
  batchSets: [] as Array<Record<string, unknown>>,
  commitState: { committed: false },
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: vi.fn(async (token: string) => ({ uid: token })),
  })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: (name: string) => {
      if (name === 'users') {
        return {
          doc: (id: string) => ({
            get: async () => ({ exists: !!users[id], data: () => users[id] }),
          }),
          where: (_field: string, _op: string, values: string[]) => ({
            get: async () => ({
              docs: Object.entries(users)
                .filter(([, u]) => values.includes(u.role))
                .map(([id, u]) => ({ id, data: () => u })),
            }),
          }),
        };
      }
      if (name === 'notifications') {
        return { doc: () => ({ id: `notif-${batchSets.length}` }) };
      }
      if (name === 'appointments') {
        return {
          doc: (id: string) => ({
            get: async () => ({ exists: !!appointments[id], data: () => appointments[id] }),
          }),
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
    batch: () => ({
      set: (_ref: unknown, data: Record<string, unknown>) => batchSets.push(data),
      commit: async () => {
        commitState.committed = true;
      },
    }),
  })),
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

import { POST } from '@/app/api/notify-role/route';

function makeRequest(body: Record<string, unknown>, idToken = 'caller-1') {
  return new Request('http://localhost/api/notify-role', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(body),
  });
}

describe('/api/notify-role — B10 caller-role authorization', () => {
  beforeEach(() => {
    batchSets.length = 0;
    commitState.committed = false;
    Object.keys(users).forEach((k) => delete users[k]);
    users['caller-1'] = { role: 'client' };
    users['broker-1'] = { role: 'broker' };
    users['accountant-1'] = { role: 'accountant' };
    users['marketing-1'] = { role: 'marketing' };
    users['director-1'] = { role: 'director' };
    users['owner-1'] = { role: 'owner' };
    users['customer-42'] = { role: 'client' };
  });

  it('rejects a request with no Authorization header', async () => {
    const req = new Request('http://localhost/api/notify-role', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roles: ['broker'], notification: { type: 'inquiry', title: 'T', message: 'M' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('allows a client to notify broker (inquiry flow), and the Director hears of it too (M1)', async () => {
    const res = await POST(
      makeRequest({ roles: ['broker'], notification: { type: 'inquiry', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(200);
    expect(batchSets.map((n) => n.uid).sort()).toEqual(['broker-1', 'director-1']);
  });

  it('a customer\'s document request reaches the accountant and the Director (M1)', async () => {
    await POST(makeRequest({ roles: ['accountant'], notification: { type: 'document_request', title: 'T', message: 'M' } }));
    expect(batchSets.map((n) => n.uid).sort()).toEqual(['accountant-1', 'director-1']);
  });

  it('a customer notice of another type does not add the Director', async () => {
    await POST(makeRequest({ roles: ['accountant'], notification: { type: 'account', title: 'T', message: 'M' } }));
    expect(batchSets.map((n) => n.uid)).toEqual(['accountant-1']);
  });

  // QA 2026-10-13: every client sends broker + director + marketing for any appointment, so
  // Marketing's bell filled with viewings it cannot see and Accounting never heard about its own.
  describe('an appointment notice goes to the appointment\'s own team', () => {
    const send = (relatedId: string) =>
      POST(
        makeRequest({
          roles: ['broker', 'director', 'marketing'],
          notification: { type: 'appointment', title: 'New Appointment Request', message: 'M', relatedId },
        })
      );
    const notified = () => batchSets.map((n) => n.uid).sort();

    beforeEach(() => {
      Object.keys(appointments).forEach((k) => delete appointments[k]);
    });

    it('a broker viewing reaches the broker and the director, not marketing', async () => {
      appointments['a1'] = { userId: 'caller-1', department: 'broker' };
      expect((await send('a1')).status).toBe(200);
      expect(notified()).toEqual(['broker-1', 'director-1']);
    });

    it('an accounting consultation reaches the accountant, who was never in the roles sent', async () => {
      appointments['a2'] = { userId: 'caller-1', department: 'accountant' };
      await send('a2');
      expect(notified()).toEqual(['accountant-1', 'director-1']);
    });

    it('a venue booking reaches marketing', async () => {
      appointments['a3'] = { userId: 'caller-1', department: 'marketing' };
      await send('a3');
      expect(notified()).toEqual(['director-1', 'marketing-1']);
    });

    it('an appointment with no department is the broker\'s, as on the dashboards', async () => {
      appointments['a4'] = { userId: 'caller-1' };
      await send('a4');
      expect(notified()).toEqual(['broker-1', 'director-1']);
    });

    it('someone else\'s appointment cannot redirect the notice: the roles sent are kept', async () => {
      appointments['a5'] = { userId: 'customer-42', department: 'accountant' };
      await send('a5');
      expect(notified()).toEqual(['broker-1', 'director-1', 'marketing-1']);
    });
  });

  it('blocks a client from notifying owner directly', async () => {
    const res = await POST(
      makeRequest({ roles: ['owner'], notification: { type: 'system', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
    expect(batchSets).toHaveLength(0);
  });

  it('blocks a client from targeting an arbitrary uid', async () => {
    const res = await POST(
      makeRequest({ uids: ['customer-42'], notification: { type: 'system', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
  });

  it('lets anyone, a customer included, send an account notice to themselves', async () => {
    const res = await POST(
      makeRequest({ uids: ['caller-1'], notification: { type: 'account', title: 'Account details updated', message: 'M' } })
    );
    expect(res.status).toBe(200);
    expect(batchSets.map((n) => n.uid)).toEqual(['caller-1']);

    batchSets.length = 0;
    const staff = await POST(
      makeRequest({ uids: ['director-1'], notification: { type: 'account', title: 'T', message: 'M' } }, 'director-1')
    );
    expect(staff.status).toBe(200);
    expect(batchSets.map((n) => n.uid)).toEqual(['director-1']);
  });

  it('the self exception covers only the caller and only account notices', async () => {
    const other = await POST(
      makeRequest({ uids: ['caller-1', 'broker-1'], notification: { type: 'account', title: 'T', message: 'M' } })
    );
    expect(other.status).toBe(403);
    const wrongType = await POST(
      makeRequest({ uids: ['caller-1'], notification: { type: 'financial', title: 'T', message: 'M' } })
    );
    expect(wrongType.status).toBe(403);
    expect(batchSets).toHaveLength(0);
  });

  it('allows an accountant to notify owner and director (pendingApprovals flow)', async () => {
    users['caller-1'] = { role: 'accountant' };
    const res = await POST(
      makeRequest({ roles: ['owner', 'director'], notification: { type: 'financial', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(200);
    expect(batchSets.map((n) => n.uid).sort()).toEqual(['director-1', 'owner-1']);
  });
  it('blocks an accountant from notifying broker/marketing by role', async () => {
    users['caller-1'] = { role: 'accountant' };
    const res = await POST(
      makeRequest({ roles: ['broker'], notification: { type: 'financial', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
  });

  it('allows an accountant to notify a specific customer by uid (quotation flow)', async () => {
    users['caller-1'] = { role: 'accountant' };
    const res = await POST(
      makeRequest({ uids: ['customer-42'], notification: { type: 'financial', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(200);
    expect(batchSets).toHaveLength(1);
    expect(batchSets[0].uid).toBe('customer-42');
  });

  // B40: createNotification() used to addDoc straight into `notifications` from the browser,
  // which forced the Firestore rule open to `allow create: if isSignedIn()`. It now routes here,
  // so the appointment-status flow needs uid targeting for the staff roles that raise it
  // (broker, marketing and accountant dashboards call updateAppointmentStatus).
  it.each(['broker', 'marketing', 'director', 'owner'])(
    'allows a %s to notify a specific customer by uid (appointment status flow)',
    async (role) => {
      users['caller-1'] = { role };
      const res = await POST(
        makeRequest({ uids: ['customer-42'], notification: { type: 'appointment', title: 'T', message: 'M' } })
      );
      expect(res.status).toBe(200);
      expect(batchSets).toHaveLength(1);
      expect(batchSets[0].uid).toBe('customer-42');
    }
  );

  it.each(['broker', 'marketing', 'director', 'owner'])(
    'blocks a %s from targeting a staff uid',
    async (role) => {
      users['caller-1'] = { role };
      const res = await POST(
        makeRequest({ uids: ['broker-1'], notification: { type: 'appointment', title: 'T', message: 'M' } })
      );
      expect(res.status).toBe(403);
      expect(batchSets).toHaveLength(0);
    }
  );

  // ── B84: the one narrow staff-target exception ────────────────────────────
  // Archive/restore is the only flow whose notification is ABOUT a staff member. Before this,
  // every staff-targeted restore 403'd and the fire-and-forget helpers swallowed it, so
  // "Account Restored" reached clients only. The widening is gated on BOTH the caller/target
  // hierarchy and type === 'account'; the tests above still pin the 403 for every other type.

  it('allows an owner to send an account notice to a director (B84 restore)', async () => {
    users['caller-1'] = { role: 'owner' };
    const res = await POST(
      makeRequest({ uids: ['director-1'], notification: { type: 'account', title: 'Account Restored', message: 'M' } })
    );
    expect(res.status).toBe(200);
    expect(batchSets).toHaveLength(1);
    expect(batchSets[0].uid).toBe('director-1');
  });

  it.each(['broker-1', 'accountant-1', 'marketing-1'])(
    'allows a director to send an account notice to %s (B84 restore)',
    async (targetUid) => {
      users['caller-1'] = { role: 'director' };
      const res = await POST(
        makeRequest({ uids: [targetUid], notification: { type: 'account', title: 'Account Restored', message: 'M' } })
      );
      expect(res.status).toBe(200);
      expect(batchSets).toHaveLength(1);
      expect(batchSets[0].uid).toBe(targetUid);
    }
  );

  // The hierarchy is one level DOWN only, mirroring canDeleteStaffAccount(). These are the
  // cases that would quietly reopen the forgery surface B40 closed if the widening were sloppy.
  it('still blocks a director from sending an account notice to the owner', async () => {
    users['caller-1'] = { role: 'director' };
    const res = await POST(
      makeRequest({ uids: ['owner-1'], notification: { type: 'account', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
    expect(batchSets).toHaveLength(0);
  });

  it('still blocks a director from sending an account notice to another director', async () => {
    users['caller-1'] = { role: 'director' };
    users['director-2'] = { role: 'director' };
    const res = await POST(
      makeRequest({ uids: ['director-2'], notification: { type: 'account', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
    expect(batchSets).toHaveLength(0);
  });

  it('still blocks an owner from sending an account notice straight to a broker', async () => {
    users['caller-1'] = { role: 'owner' };
    const res = await POST(
      makeRequest({ uids: ['broker-1'], notification: { type: 'account', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
    expect(batchSets).toHaveLength(0);
  });

  it.each(['broker', 'marketing', 'accountant'])(
    'does not extend the account exception to a %s caller',
    async (role) => {
      users['caller-1'] = { role };
      const res = await POST(
        makeRequest({ uids: ['director-1'], notification: { type: 'account', title: 'T', message: 'M' } })
      );
      expect(res.status).toBe(403);
      expect(batchSets).toHaveLength(0);
    }
  );

  it('does not let the account exception carry a non-account type to staff', async () => {
    users['caller-1'] = { role: 'owner' };
    const res = await POST(
      makeRequest({ uids: ['director-1'], notification: { type: 'financial', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
    expect(batchSets).toHaveLength(0);
  });

  it('still skips an archived staff target rather than 403ing the request', async () => {
    users['caller-1'] = { role: 'owner' };
    users['director-1'] = { role: 'director', archived: true };
    const res = await POST(
      makeRequest({ uids: ['director-1'], notification: { type: 'account', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(200);
    expect(batchSets).toHaveLength(0);
  });

  it('still refuses uid targeting for an unlisted caller role', async () => {
    users['caller-1'] = { role: 'someone-else' };
    const res = await POST(
      makeRequest({ uids: ['customer-42'], notification: { type: 'system', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
    expect(batchSets).toHaveLength(0);
  });

  it('blocks an accountant from targeting a staff uid', async () => {
    users['caller-1'] = { role: 'accountant' };
    const res = await POST(
      makeRequest({ uids: ['broker-1'], notification: { type: 'financial', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
  });

  it('allows a director to notify owner (staff_account approval flow)', async () => {
    users['caller-1'] = { role: 'director' };
    const res = await POST(
      makeRequest({ roles: ['owner'], notification: { type: 'system', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(200);
  });

  it('blocks a director from notifying broker by role', async () => {
    users['caller-1'] = { role: 'director' };
    const res = await POST(
      makeRequest({ roles: ['broker'], notification: { type: 'system', title: 'T', message: 'M' } })
    );
    expect(res.status).toBe(403);
  });

  it('skips archived recipients without failing the request', async () => {
    users['broker-1'] = { role: 'broker', archived: true };
    const res = await POST(
      makeRequest({ roles: ['broker'], notification: { type: 'inquiry', title: 'T', message: 'M' } })
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    // Only the Director (added since M1); the archived broker is skipped.
    expect(batchSets.map((n) => n.uid)).toEqual(['director-1']);
  });
});
