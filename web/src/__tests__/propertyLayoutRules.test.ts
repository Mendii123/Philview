import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { FLOOR_FILE_FRAME, LEGACY_B75_CUTOVER_EPOCH_MS } from '@/lib/layoutFrame';

/**
 * `users/{userId}/propertyLayouts/{propertyId}` -- two rules, one block.
 *
 * **C32: a Director must be able to SEE a customer's furniture layout in order to approve it, but
 * must never be able to change it.** The whole risk is a one-word edit: `allow read, write: if
 * isSelf(userId) || isPrivileged()` is the shortest way to make the preview work, it looks tidy,
 * and it silently hands staff write access to customers' saved designs.
 *
 * **B82: a save must carry the top-level `placementFrame: "floor-file"` marker.** Android v1.9.5
 * (`FirestoreLayoutStore.kt`'s `firestoreLayoutFields()`) writes it OUTSIDE `layoutJson` for exactly
 * this rule; every older build wrote only `layoutJson`/`propertyId`/`updatedAtEpochMs`, and its
 * decoder drops the marker inside `layoutJson` too. So a write without it is an old APK, whose
 * placements may be in B75's shifted frame -- and one re-saving a layout the data script already
 * converted would have every reader subtract B75's 1.2 m a SECOND time. Delete is deliberately NOT
 * gated: removing your own layout carries no frame.
 *
 * Two halves, the `staffWriteRules.test.ts` arrangement. The text half parses the file and pins
 * STRUCTURE; the emulator half EXECUTES the rules as signed-in users (`mockUserToken`). Neither can
 * tell you the rules were deployed -- only re-fetching the live ruleset does that, which is the
 * lesson B27 and the interiors rules both cost a day to learn.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

/** The block from its `match` line to the closing brace at the block's own indentation. */
function propertyLayoutsBlock(): string {
  const start = rules.indexOf('match /users/{userId}/propertyLayouts/{propertyId} {');
  expect(start, 'propertyLayouts rule block not found').toBeGreaterThan(-1);
  const end = rules.indexOf('\n    }', start);
  expect(end, 'propertyLayouts rule block has no closing brace').toBeGreaterThan(start);
  return rules.slice(start, end);
}

type Verb = 'get' | 'list' | 'create' | 'update' | 'delete';
const EXPANDS: Record<string, Verb[]> = { read: ['get', 'list'], write: ['create', 'update', 'delete'] };

/** Every `allow <verbs>: if <condition>;` in the block. */
function allowStatements(): Array<{ verbs: string[]; condition: string }> {
  return [...propertyLayoutsBlock().matchAll(/allow\s+([a-z,\s]+?)\s*:\s*if\s+([^;]+);/g)].map((m) => ({
    verbs: m[1].split(',').map((v) => v.trim()),
    condition: m[2].trim(),
  }));
}

/**
 * The ONE condition that grants `verb`. Rules are OR'd, so a second statement covering the same verb
 * -- a leftover `allow write: if isSelf(userId);` beside the gated line, say -- would silently void
 * the gate. Exactly one is the invariant.
 */
function conditionFor(verb: Verb): string {
  const covering = allowStatements().filter((s) => s.verbs.some((v) => v === verb || EXPANDS[v]?.includes(verb)));
  expect(covering, `expected exactly one allow statement covering "${verb}"`).toHaveLength(1);
  return covering[0].condition;
}

/** What the gate must test, character for character, derived from the web's own constant. */
const MARKER_CHECK = `request.resource.data.get("placementFrame", "") == "${FLOOR_FILE_FRAME}"`;

describe('propertyLayouts rules — C32, the read/write asymmetry', () => {
  it('lets an owner or director READ a customer layout', () => {
    expect(propertyLayoutsBlock()).toContain('allow read: if isSelf(userId) || isPrivileged();');
    expect(conditionFor('get')).toBe('isSelf(userId) || isPrivileged()');
    expect(conditionFor('list')).toBe('isSelf(userId) || isPrivileged()');
  });

  it('keeps every WRITE verb owner-only — reviewing a design is not editing it', () => {
    for (const verb of ['create', 'update', 'delete'] as const) {
      const condition = conditionFor(verb);
      expect(condition.startsWith('isSelf(userId)'), `${verb}: ${condition}`).toBe(true);
      expect(condition, verb).not.toContain('isPrivileged()');
      expect(condition, verb).not.toContain('isStaff()');
      // An `||` would let a second party in beside the owner.
      expect(condition, verb).not.toContain('||');
    }
  });

  it('never grants read and write in a single combined statement', () => {
    // The exact regression this guards: collapsing the two back into one `allow read, write`
    // line, which is how staff would silently gain write access to customers' layouts.
    expect(propertyLayoutsBlock()).not.toMatch(/allow\s+read\s*,\s*write/);
    const readish = new Set(['read', 'get', 'list']);
    for (const s of allowStatements()) {
      const mixes = s.verbs.some((v) => readish.has(v)) && s.verbs.some((v) => !readish.has(v));
      expect(mixes, `allow ${s.verbs.join(', ')}`).toBe(false);
    }
  });

  it('does not widen the grant to all staff', () => {
    // Brokers, accountants and marketing have no part in interior approvals. If this ever needs
    // to change, change it deliberately rather than by reaching for the broader helper.
    expect(propertyLayoutsBlock()).not.toContain('isStaff()');
  });
});

describe('propertyLayouts rules — B82, the placementFrame gate', () => {
  it('a create or update must carry the top-level floor-file marker', () => {
    expect(FLOOR_FILE_FRAME).toBe('floor-file');
    expect(conditionFor('create')).toBe(`isSelf(userId) && ${MARKER_CHECK}`);
    expect(conditionFor('update')).toBe(`isSelf(userId) && ${MARKER_CHECK}`);
  });

  it('judges the INCOMING document, never the stored one', () => {
    // Every production layout is unmarked until the data script runs, and the script is optional.
    // A gate on `resource.data` (what is stored) would refuse every v1.9.5 save over such a layout.
    const unprefixed = /(?<!request\.)resource\.data/;
    expect(conditionFor('create')).not.toMatch(unprefixed);
    expect(conditionFor('update')).not.toMatch(unprefixed);
  });

  it('reads the top-level field, not the layoutJson string', () => {
    // v1.9.5 writes the marker in BOTH places, and an old build strips BOTH, so the top-level copy
    // already tells old from new perfectly. A `.matches()` over `layoutJson` adds no discrimination
    // and couples the rule to kotlinx's exact JSON spelling -- a pretty-printer or a renamed key
    // would refuse every save, from every customer, with a correct build.
    expect(propertyLayoutsBlock()).not.toContain('.matches(');
    expect(conditionFor('create')).not.toContain('layoutJson');
    expect(conditionFor('update')).not.toContain('layoutJson');
  });

  it('does not gate delete — a customer can always remove their own layout', () => {
    expect(conditionFor('delete')).toBe('isSelf(userId)');
  });
});

// ── Emulator half: the rules executed, as real signed-in users ─────────────────────────────────
const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

const { current } = vi.hoisted(() => ({ current: { db: undefined as unknown } }));

// `interiorLayoutData.ts` imports `db` from firebaseClient, which would otherwise initialise the
// PRODUCTION app. A getter lets each test swap in an emulator client signed in as someone else.
vi.mock('@/lib/firebaseClient', () => ({
  get db() {
    return current.db;
  },
}));

const CUSTOMER = 'b82-customer';
const OTHER_CUSTOMER = 'b82-other-customer';
const DIRECTOR = 'b82-director';
const BROKER = 'b82-broker';
/** Le Top House: the one property B75 shifted, so the data script has something to convert. */
const LE_TOP_HOUSE = 'nxgNe4jtnKj8TmQA9r1o';
/** Saved after B75 shipped, the case the frozen table converts. */
const CREATED = LEGACY_B75_CUTOVER_EPOCH_MS + 60_000;

/**
 * A `PropertyLayoutDocument` as kotlinx serialises it with `encodeDefaults = true`, in declaration
 * order. `placementFrame` is present only for a v1.9.5 document: older builds' class did not
 * declare it, so their JSON never carries it.
 */
function layoutDocument(propertyId: string, stoolY: number, placementFrame?: string) {
  return {
    schemaVersion: placementFrame ? 2 : 1,
    layoutId: `layout-${propertyId}`,
    propertyId,
    propertyAssetVersion: 1,
    lastActiveFloorId: 'floor_3',
    createdAtEpochMs: CREATED,
    updatedAtEpochMs: CREATED,
    floors: [
      {
        floorId: 'floor_3',
        updatedAtEpochMs: CREATED,
        placements: [
          {
            placementId: 'stool',
            furnitureId: 'f-stool',
            floorId: 'floor_3',
            localTransform: {
              position: { x: -6, y: stoolY, z: 3.25 },
              rotationEulerDeg: { x: 0, y: 0, z: 0 },
              scale: { x: 1, y: 1, z: 1 },
            },
            createdAtEpochMs: CREATED,
            updatedAtEpochMs: CREATED,
          },
        ],
      },
    ],
    orphanedPlacements: [],
    ...(placementFrame ? { placementFrame } : {}),
  };
}

/** What Android v1.9.5 `set()`s: `firestoreLayoutFields()` in `FirestoreLayoutStore.kt`. */
function v195Save(propertyId: string, stoolY: number) {
  const layout = layoutDocument(propertyId, stoolY, FLOOR_FILE_FRAME);
  return {
    layoutJson: JSON.stringify(layout),
    propertyId,
    updatedAtEpochMs: layout.updatedAtEpochMs,
    placementFrame: FLOOR_FILE_FRAME,
  };
}

/** What every build before v1.9.5 `set()`s (FirestoreLayoutStore.kt before mobile `089020f`). */
function legacySave(propertyId: string, stoolY: number) {
  const layout = layoutDocument(propertyId, stoolY);
  return { layoutJson: JSON.stringify(layout), propertyId, updatedAtEpochMs: layout.updatedAtEpochMs };
}

type Plan = { action: 'write' | 'skip' | 'refuse'; rows: Array<{ yAfter: number }>; data?: Record<string, unknown> };
const script = createRequire(import.meta.url)('../../scripts/fix-b82-layout-frame.js') as {
  planLayoutDoc: (data: Record<string, unknown>, propertyId: string) => Plan;
};

describe.skipIf(!hasEmulator)('B82 + C32 — enforced by the emulator', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let admin: import('firebase-admin/firestore').Firestore;
  let fs: typeof import('firebase/firestore');
  let interiorLayoutData: typeof import('@/lib/interiorLayoutData');

  const as = (uid: string) => {
    current.db = clients.get(uid);
  };
  const path = (propertyId: string, uid = CUSTOMER) => `users/${uid}/propertyLayouts/${propertyId}`;
  const clientRef = (propertyId: string, uid = CUSTOMER) => fs.doc(current.db as ClientDb, path(propertyId, uid));
  const stored = async (propertyId: string) => (await admin.doc(path(propertyId)).get()).data();
  const rejects = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' });

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    admin = (await import('firebase-admin/firestore')).getFirestore(app);

    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const uid of [CUSTOMER, OTHER_CUSTOMER, DIRECTOR, BROKER]) {
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `b82-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }

    await Promise.all([
      admin.doc(`users/${CUSTOMER}`).set({ role: 'client', name: 'B82 Customer', archived: false }),
      admin.doc(`users/${OTHER_CUSTOMER}`).set({ role: 'client', name: 'B82 Other', archived: false }),
      admin.doc(`users/${DIRECTOR}`).set({ role: 'director', name: 'B82 Director' }),
      admin.doc(`users/${BROKER}`).set({ role: 'broker', name: 'B82 Broker' }),
    ]);

    interiorLayoutData = await import('@/lib/interiorLayoutData');
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  it('a v1.9.5 save is accepted, as a first save and as a re-save', async () => {
    as(CUSTOMER);
    await fs.setDoc(clientRef('b82-prop-1'), v195Save('b82-prop-1', 7.08));
    await fs.setDoc(clientRef('b82-prop-1'), v195Save('b82-prop-1', 7.1));
    expect(await stored('b82-prop-1')).toMatchObject({ placementFrame: FLOOR_FILE_FRAME, propertyId: 'b82-prop-1' });
  }, 30_000);

  it('a v1.9.5 save over a stored LEGACY layout is accepted — the gate judges the write, not the store', async () => {
    await admin.doc(path('b82-prop-2')).set(legacySave('b82-prop-2', 8.281332));
    as(CUSTOMER);
    await fs.setDoc(clientRef('b82-prop-2'), v195Save('b82-prop-2', 7.080999));
    expect((await stored('b82-prop-2'))?.placementFrame).toBe(FLOOR_FILE_FRAME);
  }, 30_000);

  it('a pre-v1.9.5 save is refused, as a first save and over an existing layout', async () => {
    as(CUSTOMER);
    await rejects(fs.setDoc(clientRef('b82-prop-3'), legacySave('b82-prop-3', 8.281332)));
    expect(await stored('b82-prop-3')).toBeUndefined();

    await admin.doc(path('b82-prop-4')).set(v195Save('b82-prop-4', 7.08));
    await rejects(fs.setDoc(clientRef('b82-prop-4'), legacySave('b82-prop-4', 8.281332)));
    expect(JSON.parse((await stored('b82-prop-4'))!.layoutJson as string).placementFrame).toBe(FLOOR_FILE_FRAME);
  }, 30_000);

  it('a top-level marker that is not exactly "floor-file" is refused', async () => {
    as(CUSTOMER);
    await rejects(fs.setDoc(clientRef('b82-prop-5'), { ...v195Save('b82-prop-5', 7.08), placementFrame: 'legacy' }));
    await rejects(fs.setDoc(clientRef('b82-prop-5'), { ...v195Save('b82-prop-5', 7.08), placementFrame: true }));
    expect(await stored('b82-prop-5')).toBeUndefined();
  }, 30_000);

  it("closes the data script's ordering hazard: an old APK cannot re-save the converted copy unmarked", async () => {
    // Exactly what `fix-b82-layout-frame.js --apply` writes (Admin SDK, so rules never see it).
    const plan = script.planLayoutDoc(legacySave(LE_TOP_HOUSE, 8.281332), LE_TOP_HOUSE);
    expect(plan.action).toBe('write');
    await admin.doc(path(LE_TOP_HOUSE)).set(plan.data!);
    const convertedY = plan.rows[0].yAfter;
    expect(convertedY).toBeCloseTo(7.080999, 5);

    // An old APK loads that copy, drops the marker on decode and saves the converted value UNMARKED
    // -- which every reader would then shift down 1.2 m a second time. The gate refuses it.
    as(CUSTOMER);
    await rejects(fs.setDoc(clientRef(LE_TOP_HOUSE), legacySave(LE_TOP_HOUSE, convertedY)));
    expect((await stored(LE_TOP_HOUSE))?.placementFrame).toBe(FLOOR_FILE_FRAME);

    // A v1.9.5 device re-saving the same copy is fine.
    await fs.setDoc(clientRef(LE_TOP_HOUSE), v195Save(LE_TOP_HOUSE, convertedY));
  }, 30_000);

  it("another customer cannot write or delete someone's layout, even a correctly marked one", async () => {
    await admin.doc(path('b82-prop-6')).set(v195Save('b82-prop-6', 7.08));
    as(OTHER_CUSTOMER);
    await rejects(fs.setDoc(clientRef('b82-prop-6'), v195Save('b82-prop-6', 0.5)));
    await rejects(fs.setDoc(clientRef('b82-prop-7'), v195Save('b82-prop-7', 0.5)));
    await rejects(fs.deleteDoc(clientRef('b82-prop-6')));
    await rejects(fs.getDoc(clientRef('b82-prop-6')));
    expect(await stored('b82-prop-6')).toMatchObject({ placementFrame: FLOOR_FILE_FRAME });
  }, 30_000);

  it('a Director can READ it through the real preview reader, and cannot write or delete it (C32)', async () => {
    await admin.doc(path('b82-prop-8')).set(v195Save('b82-prop-8', 7.08));
    as(DIRECTOR);
    const layout = await interiorLayoutData.fetchPropertyLayoutDocument(CUSTOMER, 'b82-prop-8');
    expect(layout).toMatchObject({ propertyId: 'b82-prop-8', placementFrame: FLOOR_FILE_FRAME, schemaVersion: 2 });
    expect(layout!.floors[0].placements).toHaveLength(1);

    await rejects(fs.setDoc(clientRef('b82-prop-8'), v195Save('b82-prop-8', 0.5)));
    await rejects(fs.deleteDoc(clientRef('b82-prop-8')));
  }, 30_000);

  it('control: a broker cannot read a customer layout at all', async () => {
    await admin.doc(path('b82-prop-9')).set(v195Save('b82-prop-9', 7.08));
    as(BROKER);
    await rejects(interiorLayoutData.fetchPropertyLayoutDocument(CUSTOMER, 'b82-prop-9'));
  }, 30_000);

  it('the customer can delete their own layout, marked or legacy, with no marker required', async () => {
    await admin.doc(path('b82-prop-10')).set(legacySave('b82-prop-10', 8.281332));
    await admin.doc(path('b82-prop-11')).set(v195Save('b82-prop-11', 7.08));
    as(CUSTOMER);
    await fs.deleteDoc(clientRef('b82-prop-10'));
    await fs.deleteDoc(clientRef('b82-prop-11'));
    expect(await stored('b82-prop-10')).toBeUndefined();
    expect(await stored('b82-prop-11')).toBeUndefined();
  }, 30_000);
});
