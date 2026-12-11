'use client';

import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { runGuardedWrite } from './guardedWrite';

/**
 * React wrapper over `runGuardedWrite` (Q69). One instance per list surface.
 *
 * ```tsx
 * const { isPending, guard } = useGuardedWrite();
 * <Button
 *   disabled={isPending(appointment.id)}
 *   onClick={() => guard(appointment.id, {
 *     optimistic: () => setAppointments(withStatus('Confirmed')),
 *     rollback:   () => setAppointments(previous),
 *     write:      () => updateAppointmentStatus(appointment.id, 'Confirmed', ...),
 *     errorMessage: 'Could not confirm the appointment. Please try again.',
 *   })}
 * >
 * ```
 *
 * **`isPending(key)` is true only for the row being written**, so the row's own buttons grey out
 * while the rest of the list stays live to read. A second CLICK anywhere is still suppressed by
 * `runGuardedWrite`, which checks for any in-flight key -- disabling is the visible half of the
 * guard and the suppression is the load-bearing half. Keep both: `disabled` alone loses the race
 * against a fast double-click, because React has not re-rendered yet when the second event fires.
 *
 * The pending key is held in a ref as well as state. State drives the re-render that greys the
 * button; the ref is what the suppression check reads, because two clicks in one tick both see the
 * same stale state value.
 */
export function useGuardedWrite() {
  const [pendingKey, setPendingKeyState] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const recentRef = useRef(new Map<string, number>());

  const setPendingKey = useCallback((key: string | null) => {
    pendingRef.current = key;
    setPendingKeyState(key);
  }, []);

  const guard = useCallback(
    <T,>(
      key: string,
      options: {
        optimistic?: () => void;
        rollback?: () => void;
        write: () => Promise<T>;
        /** A function when the reason depends on the failure (QA #8: director creation). */
        errorMessage: string | ((error: unknown) => string);
      },
    ) =>
      runGuardedWrite<T>({
        key,
        pendingKey: pendingRef.current,
        recent: recentRef.current,
        setPendingKey,
        optimistic: options.optimistic,
        rollback: options.rollback,
        write: options.write,
        onError: (error) => {
          const message =
            typeof options.errorMessage === 'function' ? options.errorMessage(error) : options.errorMessage;
          console.error(message, error);
          toast.error(message);
        },
      }),
    [setPendingKey],
  );

  const isPending = useCallback((key: string) => pendingKey === key, [pendingKey]);

  return { pendingKey, isPending, isBusy: pendingKey !== null, guard };
}
