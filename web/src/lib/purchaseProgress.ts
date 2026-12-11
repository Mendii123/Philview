/**
 * After-purchase progress steps (QA #22, Bench 2026-10-01): "my properties, financials (current) and
 * yes progress steps".
 *
 * One document per purchase, `purchaseProgress/{customerId}_{propertyId}` -- the same customer +
 * property key a payment schedule uses, so "the purchase" means the same thing everywhere. The
 * accountant updates the steps from the payment schedule list; the customer reads them, never
 * writes them, on My Properties (web and Android). Rules: `firestore.rules`, pinned by
 * `purchaseProgressRules.test.ts`.
 *
 * Document shape (ISO strings, not server timestamps -- the cross-platform shape rule):
 *
 *   { customerId, propertyId, propertyName,
 *     steps: { [stepKey]: { status, updatedAt, note? } },
 *     updatedAt, updatedBy, updatedByName }
 *
 * **Mirrored on Android** in `util/PurchaseProgress.kt`: the step keys, their order and the status
 * vocabulary are pinned by tests on both sides. Labels are display text and may differ slightly.
 *
 * Pure and Firestore-free, so the node-environment suite tests it.
 */

export const PURCHASE_PROGRESS_COLLECTION = 'purchaseProgress';

export const PURCHASE_STEPS = [
  { key: 'reservation', label: 'Reservation', detail: 'Reservation fee paid and the property reserved for you.' },
  { key: 'contract', label: 'Contract to Sell signed', detail: 'Your Contract to Sell is signed.' },
  { key: 'down-payment', label: 'Down payment complete', detail: 'Your down payment is fully paid.' },
  { key: 'financing', label: 'Financing approved', detail: 'Your bank or Pag-IBIG loan is approved.' },
  { key: 'construction', label: 'Construction', detail: 'Your house is being built.' },
  { key: 'turnover', label: 'Turnover', detail: 'Your property and keys are handed over to you.' },
  { key: 'title', label: 'Title transfer', detail: 'The Deed of Absolute Sale is signed and the title is in your name.' },
] as const;

export type PurchaseStepKey = (typeof PURCHASE_STEPS)[number]['key'];

/** `not-applicable`: a cash purchase skips financing, a lot-only purchase skips construction. */
export const PURCHASE_STEP_STATUSES = ['pending', 'in-progress', 'done', 'not-applicable'] as const;
export type PurchaseStepStatus = (typeof PURCHASE_STEP_STATUSES)[number];

export const PURCHASE_STEP_STATUS_LABELS: Record<PurchaseStepStatus, string> = {
  pending: 'Not started',
  'in-progress': 'In progress',
  done: 'Done',
  'not-applicable': 'Not needed',
};

export const PURCHASE_NOTE_MAX_LENGTH = 200;

export interface PurchaseStepState {
  status: PurchaseStepStatus;
  updatedAt: string | null;
  note: string | null;
}

export interface PurchaseProgress {
  id: string;
  customerId: string;
  propertyId: string;
  propertyName: string;
  steps: Record<PurchaseStepKey, PurchaseStepState>;
  updatedAt: string | null;
  updatedByName: string | null;
}

export function purchaseProgressId(customerId: string, propertyId: string): string {
  return `${customerId}_${propertyId}`;
}

function isStatus(value: unknown): value is PurchaseStepStatus {
  return typeof value === 'string' && (PURCHASE_STEP_STATUSES as readonly string[]).includes(value);
}

/** Every step present, in order; anything unreadable is "Not started", never "Done". */
export function normalizePurchaseProgress(id: string, raw: Record<string, unknown> | undefined): PurchaseProgress {
  const data = raw ?? {};
  const rawSteps = (data.steps && typeof data.steps === 'object' ? data.steps : {}) as Record<string, unknown>;
  const steps = {} as Record<PurchaseStepKey, PurchaseStepState>;
  for (const step of PURCHASE_STEPS) {
    const entry = (rawSteps[step.key] ?? {}) as Record<string, unknown>;
    steps[step.key] = {
      status: isStatus(entry.status) ? entry.status : 'pending',
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : null,
      note: typeof entry.note === 'string' && entry.note.trim() ? entry.note.trim() : null,
    };
  }
  return {
    id,
    customerId: typeof data.customerId === 'string' ? data.customerId : '',
    propertyId: typeof data.propertyId === 'string' ? data.propertyId : '',
    propertyName: typeof data.propertyName === 'string' ? data.propertyName : '',
    steps,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : null,
  };
}

export function emptyPurchaseSteps(): Record<PurchaseStepKey, PurchaseStepState> {
  return normalizePurchaseProgress('', undefined).steps;
}

export interface PurchaseProgressSummary {
  /** Steps done, out of the steps that apply. */
  done: number;
  applicable: number;
  /** The first step that applies and is not done; null when everything that applies is done. */
  current: (typeof PURCHASE_STEPS)[number] | null;
}

export function summarizePurchaseProgress(steps: Record<PurchaseStepKey, PurchaseStepState>): PurchaseProgressSummary {
  const applicable = PURCHASE_STEPS.filter((s) => steps[s.key].status !== 'not-applicable');
  return {
    done: applicable.filter((s) => steps[s.key].status === 'done').length,
    applicable: applicable.length,
    current: applicable.find((s) => steps[s.key].status !== 'done') ?? null,
  };
}

/** Steps that became "done" in this save -- the ones the customer is told about. */
export function newlyCompletedSteps(
  before: Record<PurchaseStepKey, PurchaseStepState>,
  after: Record<PurchaseStepKey, PurchaseStepState>
): (typeof PURCHASE_STEPS)[number][] {
  return PURCHASE_STEPS.filter((s) => after[s.key].status === 'done' && before[s.key].status !== 'done');
}

/** Stamps `updatedAt` only on steps whose status or note changed, and trims and caps notes. */
export function applyPurchaseStepEdits(
  before: Record<PurchaseStepKey, PurchaseStepState>,
  edits: Record<PurchaseStepKey, { status: PurchaseStepStatus; note: string }>,
  nowIso: string
): Record<PurchaseStepKey, PurchaseStepState> {
  const out = {} as Record<PurchaseStepKey, PurchaseStepState>;
  for (const step of PURCHASE_STEPS) {
    const prev = before[step.key];
    const edit = edits[step.key];
    const note = edit.note.trim().slice(0, PURCHASE_NOTE_MAX_LENGTH) || null;
    const changed = edit.status !== prev.status || note !== prev.note;
    out[step.key] = { status: edit.status, note, updatedAt: changed ? nowIso : prev.updatedAt };
  }
  return out;
}

/** The customer notice for steps completed in one save; null when none were. */
export function purchaseProgressNotice(
  propertyName: string,
  completed: (typeof PURCHASE_STEPS)[number][]
): { title: string; message: string } | null {
  if (completed.length === 0) return null;
  const names = completed.map((s) => s.label).join(', ');
  return {
    title: 'Purchase progress updated',
    message: `${propertyName || 'Your property'}: ${names} ${completed.length === 1 ? 'is' : 'are'} now done. See My Properties for details.`,
  };
}
