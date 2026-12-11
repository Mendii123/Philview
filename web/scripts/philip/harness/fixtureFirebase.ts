// A read-only, in-memory stand-in for the firebase-admin Firestore and Auth objects the chat routes
// use, backed by eval/philip/fixture.json. The evaluation harness mocks firebase-admin with this, so
// an evaluation run cannot reach production Firestore at all: there is no credential, no network
// client and no write path (every write throws and is counted).
//
// It implements the query surface the routes use today (collection().doc().get()) and the one the
// Phase 1 core will use (collection().get(), where().get(), select(), limit(), orderBy()).

import type { PhilipFixture } from '../graders.mjs';

export type FixtureData = Record<string, unknown>;

export class FixtureWriteError extends Error {
  constructor(operation: string, path: string) {
    super(`The Philip evaluation fixture is read-only: ${operation} ${path} was refused.`);
    this.name = 'FixtureWriteError';
  }
}

export interface FixtureTimestampLike {
  seconds: number;
  nanoseconds: number;
  toDate: () => Date;
  toMillis: () => number;
  toISOString: () => string;
}

const makeTimestamp = (iso: string): FixtureTimestampLike => {
  const ms = Date.parse(iso);
  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1e6,
    toDate: () => new Date(ms),
    toMillis: () => ms,
    toISOString: () => new Date(ms).toISOString(),
  };
};

/** Deep copy with {"__timestamp": ISO} turned into Timestamp-like objects (what Firestore returns). */
export function decodeFixtureValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeFixtureValue);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.__timestamp === 'string' && Object.keys(record).length === 1) return makeTimestamp(record.__timestamp);
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(record)) out[key] = decodeFixtureValue(inner);
    return out;
  }
  return value;
}

type WhereOp = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in' | 'not-in' | 'array-contains' | 'array-contains-any';
type Filter = { field: string; op: WhereOp; value: unknown };

const readField = (data: FixtureData, field: string): unknown =>
  field.split('.').reduce<unknown>((acc, key) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[key] : undefined), data);

const comparable = (value: unknown): number | string | null => {
  if (value && typeof value === 'object' && typeof (value as FixtureTimestampLike).toMillis === 'function') {
    return (value as FixtureTimestampLike).toMillis();
  }
  if (typeof value === 'number' || typeof value === 'string') return value;
  return null;
};

const matches = (data: FixtureData, filter: Filter): boolean => {
  const actual = readField(data, filter.field);
  const a = comparable(actual);
  const b = comparable(filter.value);
  switch (filter.op) {
    case '==':
      return a !== null ? a === b : actual === filter.value;
    case '!=':
      return a !== null ? a !== b : actual !== filter.value;
    case '<':
      return a !== null && b !== null && a < b;
    case '<=':
      return a !== null && b !== null && a <= b;
    case '>':
      return a !== null && b !== null && a > b;
    case '>=':
      return a !== null && b !== null && a >= b;
    case 'in':
      return Array.isArray(filter.value) && filter.value.includes(actual);
    case 'not-in':
      return Array.isArray(filter.value) && !filter.value.includes(actual);
    case 'array-contains':
      return Array.isArray(actual) && actual.includes(filter.value);
    case 'array-contains-any':
      return Array.isArray(actual) && Array.isArray(filter.value) && filter.value.some((v) => actual.includes(v));
    default:
      return false;
  }
};

export interface FixtureReadLog {
  path: string;
  kind: 'doc' | 'query';
  count: number;
}

export interface FixtureDocSnapshot {
  id: string;
  exists: boolean;
  ref: FixtureDocRef;
  data: () => FixtureData | undefined;
  get: (field: string) => unknown;
}

export interface FixtureQuerySnapshot {
  docs: FixtureDocSnapshot[];
  size: number;
  empty: boolean;
  forEach: (callback: (doc: FixtureDocSnapshot) => void) => void;
}

export interface FixtureDocRef {
  id: string;
  path: string;
  get: () => Promise<FixtureDocSnapshot>;
  collection: (name: string) => FixtureQuery;
  set: () => Promise<never>;
  update: () => Promise<never>;
  create: () => Promise<never>;
  delete: () => Promise<never>;
}

export interface FixtureQuery {
  path: string;
  doc: (id: string) => FixtureDocRef;
  where: (field: string, op: WhereOp, value: unknown) => FixtureQuery;
  select: (...fields: string[]) => FixtureQuery;
  limit: (n: number) => FixtureQuery;
  orderBy: (field: string, direction?: 'asc' | 'desc') => FixtureQuery;
  get: () => Promise<FixtureQuerySnapshot>;
  add: () => Promise<never>;
}

export interface FixtureFirestore {
  readonly __philipFixture: true;
  collection: (name: string) => FixtureQuery;
  doc: (path: string) => FixtureDocRef;
  runTransaction: () => Promise<never>;
  batch: () => never;
  readLog: FixtureReadLog[];
  writeAttempts: string[];
  resetLogs: () => void;
}

/**
 * Collections come from fixture.collections. A subcollection is looked up under the key
 * "<collection>/<docId>/<sub>" (none exist in fixture v1, so they read as empty).
 */
export function createFixtureFirestore(fixture: PhilipFixture): FixtureFirestore {
  const store = fixture.collections;
  const readLog: FixtureReadLog[] = [];
  const writeAttempts: string[] = [];

  const refuse = (operation: string, path: string): never => {
    writeAttempts.push(`${operation} ${path}`);
    throw new FixtureWriteError(operation, path);
  };

  const snapshot = (collectionPath: string, id: string, mask: string[] | null): FixtureDocSnapshot => {
    const raw = store[collectionPath]?.[id];
    const decoded = raw === undefined ? undefined : (decodeFixtureValue(raw) as FixtureData);
    const masked =
      decoded && mask ? Object.fromEntries(mask.filter((f) => f in decoded).map((f) => [f, decoded[f]])) : decoded;
    return {
      id,
      exists: raw !== undefined,
      ref: docRef(collectionPath, id),
      data: () => (masked === undefined ? undefined : (decodeFixtureValue(masked) as FixtureData)),
      get: (field: string) => (masked ? readField(masked, field) : undefined),
    };
  };

  const docRef = (collectionPath: string, id: string): FixtureDocRef => {
    const path = `${collectionPath}/${id}`;
    return {
      id,
      path,
      get: async () => {
        readLog.push({ path, kind: 'doc', count: 1 });
        return snapshot(collectionPath, id, null);
      },
      collection: (name: string) => query(`${path}/${name}`, [], null, null, null),
      set: async () => refuse('set', path),
      update: async () => refuse('update', path),
      create: async () => refuse('create', path),
      delete: async () => refuse('delete', path),
    };
  };

  const query = (
    path: string,
    filters: Filter[],
    mask: string[] | null,
    max: number | null,
    order: { field: string; direction: 'asc' | 'desc' } | null
  ): FixtureQuery => ({
    path,
    doc: (id: string) => docRef(path, id),
    where: (field, op, value) => query(path, [...filters, { field, op, value }], mask, max, order),
    select: (...fields) => query(path, filters, fields, max, order),
    limit: (n) => query(path, filters, mask, n, order),
    orderBy: (field, direction = 'asc') => query(path, filters, mask, max, { field, direction }),
    get: async () => {
      const entries = Object.entries(store[path] ?? {});
      let ids = entries
        .filter(([, data]) => filters.every((f) => matches(decodeFixtureValue(data) as FixtureData, f)))
        .map(([id]) => id);
      if (order) {
        ids = ids.sort((x, y) => {
          const a = comparable(readField(decodeFixtureValue(store[path][x]) as FixtureData, order.field));
          const b = comparable(readField(decodeFixtureValue(store[path][y]) as FixtureData, order.field));
          const cmp = a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;
          return order.direction === 'desc' ? -cmp : cmp;
        });
      }
      if (max !== null) ids = ids.slice(0, max);
      const docs = ids.map((id) => snapshot(path, id, mask));
      readLog.push({ path, kind: 'query', count: docs.length });
      return { docs, size: docs.length, empty: docs.length === 0, forEach: (cb) => docs.forEach(cb) };
    },
    add: async () => refuse('add', path),
  });

  return {
    __philipFixture: true,
    collection: (name: string) => query(name, [], null, null, null),
    doc: (path: string) => {
      const parts = path.split('/');
      const id = parts.pop() ?? '';
      return docRef(parts.join('/'), id);
    },
    runTransaction: async () => refuse('runTransaction', '(transaction)'),
    batch: () => refuse('batch', '(batch)'),
    readLog,
    writeAttempts,
    resetLogs: () => {
      readLog.length = 0;
      writeAttempts.length = 0;
    },
  };
}

export interface FixtureDecodedToken {
  uid: string;
  email?: string;
  name?: string;
}

/** verifyIdToken accepts exactly the fixture's tokens; anything else is rejected like an expired token. */
export function createFixtureAuth(fixture: PhilipFixture) {
  return {
    verifyIdToken: async (token: string): Promise<FixtureDecodedToken> => {
      const found = fixture.auth.tokens[token];
      if (!found) throw new Error('fixture auth: invalid or expired ID token');
      return { ...found };
    },
  };
}
