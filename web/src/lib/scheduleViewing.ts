import type { ClientAction } from '@/types/actions';

/**
 * What a "Schedule Viewing" button hands to the Appointments page (Q87 H1).
 *
 * The buttons used to set the dashboard's own state and then navigate, and the navigation remounts
 * the page tree, so the booking form arrived closed and with no property. This is the action Philip
 * already uses to open the form for a listing, so the button and the chat share one path through
 * `AppShell`'s module-level `clientAction`, which survives the navigation.
 *
 * It never carries `autoSubmit`: the button opens a prefilled form and the customer sends it.
 */
export function scheduleViewingAction(propertyId: string, now: number = Date.now()): ClientAction {
  return {
    type: 'client',
    name: 'schedule_appointment',
    payload: { propertyId },
    actionId: `schedule-viewing:${propertyId}:${now}`,
  };
}
