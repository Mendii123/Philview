import { collection, doc, getDoc, onSnapshot, query, setDoc, where, type Unsubscribe } from 'firebase/firestore';
import { newestFirst } from './newestFirst';
import { db } from './firebaseClient';
import { createNotificationsForUids } from './notifications';
import {
  PURCHASE_PROGRESS_COLLECTION,
  type PurchaseProgress,
  type PurchaseStepKey,
  type PurchaseStepState,
  newlyCompletedSteps,
  normalizePurchaseProgress,
  purchaseProgressId,
  purchaseProgressNotice,
} from './purchaseProgress';

/** Firestore half of the after-purchase progress steps (see `src/lib/purchaseProgress.ts`). */

export async function fetchPurchaseProgress(customerId: string, propertyId: string): Promise<PurchaseProgress> {
  const id = purchaseProgressId(customerId, propertyId);
  const snap = await getDoc(doc(db, PURCHASE_PROGRESS_COLLECTION, id));
  return normalizePurchaseProgress(id, snap.exists() ? snap.data({ serverTimestamps: 'estimate' }) : { customerId, propertyId });
}

/** The customer's own purchases, live. The query is scoped to them, which is what the rules allow. */
export function listenCustomerPurchaseProgress(
  customerId: string,
  onUpdate: (rows: PurchaseProgress[]) => void,
  onError: (error: Error) => void = () => undefined
): Unsubscribe {
  return onSnapshot(
    query(collection(db, PURCHASE_PROGRESS_COLLECTION), where('customerId', '==', customerId)),
    (snapshot) => onUpdate(newestFirst(snapshot.docs.map((d) => normalizePurchaseProgress(d.id, d.data({ serverTimestamps: 'estimate' }))))),
    onError
  );
}

/**
 * Accountant / privileged only (rules). Writes the whole document, then tells the customer about
 * any step that became "done". The notice is fire-and-forget like every notification helper: a
 * failed notice must not turn a saved update into a reported failure.
 */
export async function savePurchaseProgress(input: {
  customerId: string;
  propertyId: string;
  propertyName: string;
  before: Record<PurchaseStepKey, PurchaseStepState>;
  steps: Record<PurchaseStepKey, PurchaseStepState>;
  updatedBy: string;
  updatedByName: string;
  nowIso: string;
}): Promise<void> {
  const id = purchaseProgressId(input.customerId, input.propertyId);
  await setDoc(doc(db, PURCHASE_PROGRESS_COLLECTION, id), {
    customerId: input.customerId,
    propertyId: input.propertyId,
    propertyName: input.propertyName,
    steps: input.steps,
    updatedAt: input.nowIso,
    updatedBy: input.updatedBy,
    updatedByName: input.updatedByName,
  });
  const notice = purchaseProgressNotice(input.propertyName, newlyCompletedSteps(input.before, input.steps));
  if (notice) {
    void createNotificationsForUids([input.customerId], { type: 'financial', title: notice.title, message: notice.message, relatedId: id });
  }
}
