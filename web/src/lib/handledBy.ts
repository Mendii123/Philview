import { auth } from './firebaseClient';

/**
 * Who confirmed, closed or answered a record (scope 7.2: the Director reviews what brokers,
 * accountants and marketing coordinators did). Spread into every staff status/response write:
 * firestore.rules require `handledBy` to be the writer's own uid on those writes. Only the uid is
 * stored -- the customer can read these records, so no staff name or email goes on them; the
 * Director's feed looks the name up from the staff accounts it already loads.
 */
export function handledByStamp(): { handledBy: string } | Record<string, never> {
  const user = auth.currentUser;
  return user ? { handledBy: user.uid } : {};
}
