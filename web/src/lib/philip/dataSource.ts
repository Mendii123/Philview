/**
 * Everything Philip reads from Firestore, behind one interface (Philip Grounded Core Plan, "Data access").
 *
 * `createAdminDataSource(db)` is the production implementation over the firebase-admin Firestore
 * object; tests and the evaluation pass fakes. Neither chat route calls the MCP server any more.
 *
 * ACCESS CONTROL LIVES HERE. The Admin SDK ignores firestore.rules, so:
 * - every private read takes the uid as an argument, and the routes only ever pass the uid that
 *   `verifyIdToken` returned (never `body.user`);
 * - every private query is a single-field equality on that uid;
 * - archived accounts get no account data (enforced by the caller, `facts.ts`);
 * - field masks (`.select()`) keep embeddings, images and coordinates out of the process;
 * - there is no write method at all.
 */
import { buildDefaultBalance, mapAccountBalanceDoc, type AccountBalanceRecord } from '@/lib/accountBalanceShape';
import { isLotStatus, type LotStatus } from '@/lib/lotPricing';
import { normalizePurchaseProgress, type PurchaseProgress } from '@/lib/purchaseProgress';

// ── The minimal Firestore surface used (the firebase-admin types satisfy it structurally) ────────
export interface DbDocSnapshotLike {
  id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}
export interface DbQuerySnapshotLike {
  docs: Array<{ id: string; data(): Record<string, unknown> | undefined }>;
}
export interface DbQueryLike {
  where(field: string, op: '==', value: string): DbQueryLike;
  select(...fields: string[]): DbQueryLike;
  get(): Promise<DbQuerySnapshotLike>;
}
export interface DbCollectionLike extends DbQueryLike {
  doc(id: string): { get(): Promise<DbDocSnapshotLike> };
}
export interface DbLike {
  collection(name: string): DbCollectionLike;
}

// ── Records ──────────────────────────────────────────────────────────────────────────────────────
export interface NearbyPlace {
  name: string;
  type?: string;
  distance?: string;
}

/** A listing (a house design in `properties/`), with only the fields Philip may quote. */
export interface CatalogueProperty {
  id: string;
  name: string;
  type?: string;
  status?: string;
  /** Raw stored price; facts.ts decides whether it is a published price (data-quality layer). */
  price?: number;
  priceBasis?: string;
  location?: string;
  bedrooms?: number;
  bathrooms?: number;
  floorArea?: number;
  lotArea?: number;
  parkingSlots?: number;
  stories?: number;
  completionYear?: string;
  paymentScheme?: string;
  developer?: string;
  features: string[];
  nearbyPlaces: NearbyPlace[];
  description?: string;
  /** Set by PMDI staff once bedrooms/bathrooms/floor area are real. Until then they are "as listed". */
  specsVerified: boolean;
  lotId?: string;
}

/** A bookable venue the Marketing Coordinator manages (venues/). Name and capacity only: notes may be internal. */
export interface VenueRow {
  id: string;
  name: string;
  capacity?: number;
}

export interface LotRow {
  id: string;
  block: number | null;
  number: string;
  areaSqm: number | null;
  status: LotStatus;
  pricePerSqm: number | null;
  /** The house design offered on this parcel, if any. */
  propertyId: string | null;
}

export interface BalanceFacts {
  record: AccountBalanceRecord;
  /** accountBalances/{uid} is the live source; 'legacy' = derived from users/{uid}; 'none' = neither exists. */
  source: 'accountBalances' | 'legacy' | 'none';
}

export interface ScheduleRow {
  id: string;
  propertyName: string;
  totalPrice: number;
  downPayment: number;
  monthlyAmortization: number;
  termMonths: number;
  interestRate: number;
  paidPeriods: number;
  totalPeriods: number;
  /** The first period that is not paid. */
  nextDue: { periodNumber: number; dueDateIso: string; amount: number; status: string } | null;
}

export interface AppointmentRow {
  id: string;
  propertyName: string;
  date: string;
  time: string;
  status: string;
  type: string;
  department?: string;
  responseNote?: string;
  dismissedByClient: boolean;
}

export interface InquiryRow {
  id: string;
  propertyName: string;
  message: string;
  date: string;
  status: string;
  response?: string;
  department?: string;
  sortMs: number;
}

export interface DocumentRequestRow {
  id: string;
  documentType: string;
  status: string;
  staffNote?: string;
  sortMs: number;
}

export interface QuotationRow {
  id: string;
  propertyName: string;
  totalPrice: number;
  downPaymentPercentage: number;
  downPayment: number;
  loanAmount: number;
  interestRate: number;
  termMonths: number;
  estimatedMonthlyAmortization: number;
  status: string;
  validUntilIso: string | null;
  sortMs: number;
}

export interface PhilipDataSource {
  getCatalogue(): Promise<CatalogueProperty[]>;
  getLots(): Promise<LotRow[]>;
  /** Active venues only (Bench, 2026-10-04: Philip lists them, then guides to a venue consultation). */
  getVenues(): Promise<VenueRow[]>;
  getBalance(uid: string): Promise<BalanceFacts>;
  getPaymentSchedules(uid: string): Promise<ScheduleRow[]>;
  getAppointments(uid: string): Promise<AppointmentRow[]>;
  getInquiries(uid: string): Promise<InquiryRow[]>;
  getDocumentRequests(uid: string): Promise<DocumentRequestRow[]>;
  getQuotations(uid: string): Promise<QuotationRow[]>;
  getPurchaseProgress(uid: string): Promise<PurchaseProgress[]>;
}

// ── Field coercion ───────────────────────────────────────────────────────────────────────────────
const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;
const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const toNumber = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Timestamp | Date | ISO string -> epoch ms (0 when unreadable). */
export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value === 'object') {
    const candidate = value as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof candidate.toMillis === 'function') return candidate.toMillis();
    if (typeof candidate.toDate === 'function') return candidate.toDate().getTime();
    if (typeof candidate.seconds === 'number') return candidate.seconds * 1000;
  }
  return 0;
}

const isoDay = (value: unknown): string | null => {
  const ms = toMillis(value);
  return ms ? new Date(ms).toISOString().slice(0, 10) : null;
};

export function mapCatalogueDoc(id: string, data: Record<string, unknown>): CatalogueProperty {
  const features = Array.isArray(data.features)
    ? data.features.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    : [];
  const nearbyPlaces = Array.isArray(data.nearbyPlaces)
    ? data.nearbyPlaces
        .map((raw): NearbyPlace | null => {
          if (!raw || typeof raw !== 'object') return null;
          const place = raw as Record<string, unknown>;
          const name = str(place.name);
          return name ? { name, type: str(place.type), distance: str(place.distance) } : null;
        })
        .filter((p): p is NearbyPlace => p !== null)
    : [];
  return {
    id,
    name: str(data.name) ?? id,
    type: str(data.type),
    status: str(data.status),
    price: num(data.price),
    priceBasis: str(data.priceBasis),
    location: str(data.location),
    bedrooms: num(data.bedrooms),
    bathrooms: num(data.bathrooms),
    floorArea: num(data.floorArea),
    lotArea: num(data.lotArea),
    parkingSlots: num(data.parkingSlots),
    stories: num(data.stories),
    completionYear: str(data.completionYear) ?? (num(data.completionYear) !== undefined ? String(data.completionYear) : undefined),
    paymentScheme: str(data.paymentScheme),
    developer: str(data.developer),
    features,
    nearbyPlaces,
    description: str(data.description),
    specsVerified: data.specsVerified === true,
    lotId: str(data.lotId),
  };
}

export function mapLotDoc(id: string, data: Record<string, unknown>): LotRow {
  const block = data.block;
  return {
    id,
    block: typeof block === 'number' && Number.isFinite(block) ? block : null,
    number: typeof data.number === 'string' ? data.number : String(data.number ?? ''),
    areaSqm: num(data.areaSqm) ?? null,
    // An unrecognised status must never read as available (the lots.ts rule).
    status: isLotStatus(data.status) ? data.status : 'not-available',
    pricePerSqm: num(data.pricePerSqm) ?? null,
    propertyId: str(data.propertyId) ?? null,
  };
}

export function mapScheduleDoc(id: string, data: Record<string, unknown>): ScheduleRow {
  const payments = Array.isArray(data.payments) ? (data.payments as Array<Record<string, unknown>>) : [];
  const ordered = payments
    .map((p, index) => ({
      periodNumber: toNumber(p.periodNumber ?? index + 1),
      dueDateIso: isoDay(p.dueDate) ?? '',
      amount: toNumber(p.totalPayment),
      status: typeof p.status === 'string' ? p.status : 'pending',
    }))
    .sort((a, b) => a.periodNumber - b.periodNumber);
  const next = ordered.find((p) => p.status !== 'paid') ?? null;
  return {
    id,
    propertyName: str(data.propertyName) ?? 'your property',
    totalPrice: toNumber(data.totalPrice),
    downPayment: toNumber(data.downPayment),
    monthlyAmortization: toNumber(data.monthlyAmortization),
    termMonths: toNumber(data.termMonths),
    interestRate: toNumber(data.interestRate),
    paidPeriods: ordered.filter((p) => p.status === 'paid').length,
    totalPeriods: ordered.length,
    nextDue: next,
  };
}

const PROPERTY_FIELDS = [
  'name', 'type', 'status', 'price', 'location', 'bedrooms', 'bathrooms', 'floorArea', 'lotArea', 'parkingSlots',
  'stories', 'completionYear', 'paymentScheme', 'developer', 'features', 'nearbyPlaces', 'description',
  'specsVerified', 'lotId', 'priceBasis',
];
const LOT_FIELDS = ['block', 'number', 'areaSqm', 'status', 'pricePerSqm', 'propertyId'];

/**
 * The production data source. `db` is `getFirestore(adminApp)`. Every query is a single-field equality
 * filter (no composite index) and every list is sorted and capped in JavaScript by the caller.
 */
export function createAdminDataSource(db: DbLike): PhilipDataSource {
  const byUid = async (collection: string, field: 'customerId' | 'userId', uid: string, fields?: string[]) => {
    let query: DbQueryLike = db.collection(collection).where(field, '==', uid);
    if (fields) query = query.select(...fields);
    const snap = await query.get();
    return snap.docs;
  };

  return {
    async getCatalogue() {
      const snap = await db.collection('properties').select(...PROPERTY_FIELDS).get();
      return snap.docs.map((d) => mapCatalogueDoc(d.id, d.data() ?? {}));
    },
    async getLots() {
      const snap = await db.collection('lots').select(...LOT_FIELDS).get();
      return snap.docs.map((d) => mapLotDoc(d.id, d.data() ?? {}));
    },
    async getVenues() {
      // `notes` is never read: it is the coordinator's own text and may be internal.
      const snap = await db.collection('venues').select('name', 'capacity', 'active').get();
      return snap.docs
        .map((d) => ({ id: d.id, data: d.data() ?? {} }))
        // Same rule as venues.ts: only an explicit `active: false` retires a venue.
        .filter(({ data }) => data.active !== false && str(data.name))
        .map(({ id, data }) => ({ id, name: str(data.name) as string, capacity: num(data.capacity) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async getBalance(uid) {
      const balanceSnap = await db.collection('accountBalances').doc(uid).get();
      if (balanceSnap.exists) {
        return { record: mapAccountBalanceDoc({ id: uid, data: () => balanceSnap.data() }), source: 'accountBalances' };
      }
      // The Balance page's own fallback: legacy fields on users/{uid}, flagged as such.
      const userSnap = await db.collection('users').doc(uid).get();
      if (userSnap.exists) {
        return { record: buildDefaultBalance(uid, userSnap.data()), source: 'legacy' };
      }
      return { record: buildDefaultBalance(uid), source: 'none' };
    },
    async getPaymentSchedules(uid) {
      const docs = await byUid('paymentSchedules', 'customerId', uid, [
        'propertyName', 'totalPrice', 'downPayment', 'monthlyAmortization', 'termMonths', 'interestRate', 'payments',
      ]);
      return docs.map((d) => mapScheduleDoc(d.id, d.data() ?? {}));
    },
    async getAppointments(uid) {
      const docs = await byUid('appointments', 'userId', uid, [
        'propertyName', 'date', 'time', 'status', 'type', 'department', 'responseNote', 'dismissedByClient',
      ]);
      return docs.map((d) => {
        const data = d.data() ?? {};
        return {
          id: d.id,
          propertyName: str(data.propertyName) ?? 'General consultation',
          date: str(data.date) ?? '',
          time: str(data.time) ?? '',
          status: str(data.status) ?? 'Pending',
          type: str(data.type) ?? 'Consultation',
          department: str(data.department),
          responseNote: str(data.responseNote),
          dismissedByClient: data.dismissedByClient === true,
        };
      });
    },
    async getInquiries(uid) {
      const docs = await byUid('inquiries', 'userId', uid, [
        'propertyName', 'message', 'date', 'status', 'response', 'department', 'createdAt', 'updatedAt',
      ]);
      return docs.map((d) => {
        const data = d.data() ?? {};
        return {
          id: d.id,
          propertyName: str(data.propertyName) ?? 'General inquiry',
          // Customer-authored and placed in the prompt: one line, no quotes, so it cannot forge a Facts line.
          message: (str(data.message) ?? '').replace(/\s+/g, ' ').replace(/"/g, "'").trim().slice(0, 200),
          date: str(data.date) ?? isoDay(data.createdAt) ?? '',
          status: str(data.status) ?? 'Pending',
          response: str(data.response)?.slice(0, 300),
          department: str(data.department),
          sortMs: toMillis(data.updatedAt) || toMillis(data.createdAt) || toMillis(data.date),
        };
      });
    },
    async getDocumentRequests(uid) {
      const docs = await byUid('documentRequests', 'customerId', uid, [
        'documentType', 'status', 'staffNote', 'createdAt', 'updatedAt',
      ]);
      return docs.map((d) => {
        const data = d.data() ?? {};
        return {
          id: d.id,
          documentType: str(data.documentType) ?? 'Other',
          status: str(data.status) ?? 'requested',
          staffNote: str(data.staffNote)?.slice(0, 300),
          sortMs: toMillis(data.updatedAt) || toMillis(data.createdAt),
        };
      });
    },
    async getQuotations(uid) {
      const docs = await byUid('quotations', 'customerId', uid, [
        'propertyName', 'totalPrice', 'downPaymentPercentage', 'downPayment', 'loanAmount', 'interestRate',
        'termMonths', 'estimatedMonthlyAmortization', 'status', 'validUntil', 'createdAt',
      ]);
      return docs.map((d) => {
        const data = d.data() ?? {};
        return {
          id: d.id,
          propertyName: str(data.propertyName) ?? 'a property',
          totalPrice: toNumber(data.totalPrice),
          downPaymentPercentage: toNumber(data.downPaymentPercentage),
          downPayment: toNumber(data.downPayment),
          loanAmount: toNumber(data.loanAmount),
          interestRate: toNumber(data.interestRate),
          termMonths: toNumber(data.termMonths),
          estimatedMonthlyAmortization: toNumber(data.estimatedMonthlyAmortization),
          status: str(data.status) ?? 'sent',
          validUntilIso: isoDay(data.validUntil),
          sortMs: toMillis(data.createdAt),
        };
      });
    },
    async getPurchaseProgress(uid) {
      const docs = await byUid('purchaseProgress', 'customerId', uid);
      return docs.map((d) => normalizePurchaseProgress(d.id, d.data() ?? {}));
    },
  };
}
