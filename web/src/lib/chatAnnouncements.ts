import type { ChatAction, ClientActionName } from '@/types/actions';

/*
 * What Philip says it is doing, and where each chat action lands. Kept apart from
 * `chatWidgetActions.ts` on purpose: `AppShell` (static, on every route) imports
 * `clientActionPage()`, and that module pulls in the FAQ knowledge base, which an anonymous visitor
 * of `/` must not download. Types only here.
 */

/**
 * The client page each client action lands on. `AppShell.handleChatAction()` navigates with this,
 * and `announceAction()` names the same page, so what Philip says and where the customer ends up
 * cannot drift apart. `show_property` with a `propertyId` goes to the property's own detail page
 * instead (see `announceAction`).
 */
export function clientActionPage(name: ClientActionName): string {
  switch (name) {
    case 'filter_properties':
    case 'clear_property_filters':
    case 'set_view_mode':
    case 'show_property':
    case 'close_property':
      return 'properties';
    case 'schedule_appointment':
    case 'submit_appointment':
    case 'reset_appointment_form':
    case 'toggle_appointment_form':
    case 'cancel_appointment':
    case 'dismiss_appointment':
    case 'reschedule_appointment':
    case 'view_confirmed_property':
    case 'open_ar_view':
    case 'show_responses':
      return 'appointments';
    case 'show_balance':
      return 'balance';
    case 'show_company_details':
      return 'company';
    default:
      return 'dashboard';
  }
}

const CHAT_PAGE_LABELS: Record<string, string> = {
  chat_history: 'Past conversations',
  'reset-password': 'Reset password',
  dashboard: 'your Dashboard',
  properties: 'Browse Properties',
  myProperties: 'My Properties',
  wishlist: 'your saved properties',
  balance: 'your Balance',
  appointments: 'Appointments',
  inquiries: 'My Inquiries',
  documents: 'My Documents',
  interiors: 'My Interior Requests',
  company: 'Company Details',
  profile: 'your Profile',
  faqs: 'FAQs',
};

/** The words a customer sees for a page Philip opens. Unknown targets are spelled out, never hidden. */
export function chatPageLabel(page: string): string {
  return CHAT_PAGE_LABELS[page] ?? page.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ');
}

const CLIENT_ACTION_PURPOSE: Partial<Record<ClientActionName, string>> = {
  filter_properties: 'to show the matching properties',
  clear_property_filters: 'to clear your filters',
  close_property: 'to close the property details',
  schedule_appointment: 'to open the booking form',
  submit_appointment: 'to send your appointment request',
  reset_appointment_form: 'to clear the booking form',
  toggle_appointment_form: 'to open the booking form',
  cancel_appointment: 'to cancel your appointment',
  dismiss_appointment: 'to remove that appointment from your list',
  reschedule_appointment: 'to reschedule your appointment',
  view_confirmed_property: 'to show your confirmed viewing',
  open_ar_view: 'to show how to view it in AR',
  show_responses: 'to show your appointment updates',
  escalate_inquiry: 'after sending your question to our team',
};

function payloadText(action: ChatAction, ...keys: string[]): string | null {
  const payload = (action as { payload?: Record<string, unknown> }).payload;
  for (const key of keys) {
    const value = payload?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/**
 * Bench, 2026-10-02: "I want it to communicate to me clearly about what it's about to do." Every
 * action Philip runs is announced in the chat in plain words, naming the page it opens -- a reply
 * from the model can be vague or even ask "Shall I open…?" for an action that is already running,
 * so this line is built from the action itself, never from the model's text. It does not ask:
 * confirmation stays exactly where `shouldConfirmAction()` puts it.
 */
export function announceAction(action: ChatAction): string {
  if (action.type === 'logout') return 'Signing you out.';
  if (action.type === 'navigate') return `Taking you to ${chatPageLabel(action.target)}.`;

  const name = payloadText(action, 'propertyName', 'query', 'name');
  // With or without a propertyId the customer lands on the property's own page (Browse Properties
  // opens it from the query), so the line names the property, not the list.
  if (action.name === 'show_property') return `Opening ${name ?? 'the property'}'s details page.`;
  let purpose = CLIENT_ACTION_PURPOSE[action.name] ?? '';
  if (action.name === 'set_view_mode') {
    purpose = payloadText(action, 'mode', 'view') === 'map' ? 'to switch to the map view' : 'to switch the view';
  }
  if (action.name === 'filter_properties' && payloadText(action, 'location')) {
    purpose = `to show properties in ${payloadText(action, 'location')}`;
  }
  // The same action either SENDS the request (autoSubmit, always confirmed first) or only fills the
  // form. Saying "open the booking form" for both left the customer not knowing a request had gone
  // out (Bench, 2026-10-02) -- the two are announced differently, and the result is reported
  // afterwards by `appointmentRequestSentNote()`.
  if (action.name === 'schedule_appointment') {
    purpose =
      (action as { payload?: Record<string, unknown> }).payload?.autoSubmit === true
        ? 'to send your appointment request'
        : `to fill in the booking form. ${APPOINTMENT_NOT_SENT_HINT}`;
    const page = chatPageLabel(clientActionPage(action.name));
    return `Taking you to ${page} ${purpose}${purpose.endsWith('.') ? '' : '.'}`;
  }
  const page = chatPageLabel(clientActionPage(action.name));
  return `Taking you to ${page}${purpose ? ` ${purpose}` : ''}.`;
}

/** Said whenever Philip fills the booking form without sending it. The button label is the form's own. */
export const APPOINTMENT_NOT_SENT_HINT = 'Nothing is sent until you press Request Appointment.';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** `2026-10-20` -> `October 20, 2026`. Parsed by hand: `new Date('2026-10-20')` is UTC and can land a day early. */
export function chatDateLabel(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!match) return date;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${month} ${Number(match[3])}, ${match[1]}` : date;
}

/** `14:00` -> `2:00 PM`. */
export function chatTimeLabel(time: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return time;
  const hour = Number(match[1]);
  if (hour > 23) return time;
  return `${hour % 12 === 0 ? 12 : hour % 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
}

/**
 * What Philip says once a request it sent has actually been SAVED (Bench, 2026-10-02: "it didn't
 * tell me or notify me it already requested the appointment"). Built from the saved appointment,
 * never from the model's text, and it says "request" and "pending": nothing is booked until staff
 * confirm (the no-autonomous-approval rule). Unlike the "Taking you to…" lines this one STAYS in
 * the history sent to the model, so Philip knows the request exists. Android: `ChatAnnouncements.kt`.
 */
export function appointmentRequestSentNote(appointment: {
  type: string;
  propertyName?: string | null;
  date: string;
  time: string;
}): string {
  const property = appointment.propertyName?.trim();
  const forProperty = property && property !== 'Consultation' ? ` for ${property}` : '';
  return (
    `Your appointment request has been sent: ${appointment.type}${forProperty} on ` +
    `${chatDateLabel(appointment.date)} at ${chatTimeLabel(appointment.time)}. ` +
    'It is pending until our team confirms it. You can see it under Pending appointments.'
  );
}

export const APPOINTMENT_REQUEST_FAILED_NOTE =
  'I could not send your appointment request, so nothing was requested. Please try again, or press Request Appointment on the form.';

/** The request could not be sent on its own (no matching property), so only the form was filled. */
export const APPOINTMENT_FORM_ONLY_NOTE =
  `I filled in the booking form, but I could not match the property, so no request has been sent yet. Choose the property on the form. ${APPOINTMENT_NOT_SENT_HINT}`;

/**
 * Whether a saved bot message is one of the lines above. They are facts about the screen, not
 * Philip's words, so they are left out of the history sent back to the model (both chat routes and
 * the widget) -- otherwise the model learns to write "Taking you to…" without running anything.
 * Android writes the same sentences.
 */
export function isActionAnnouncement(text: string): boolean {
  const t = text.trim();
  return t.startsWith('Taking you to ') || t === 'Signing you out.' || (t.startsWith('Opening ') && t.endsWith("'s details page."));
}
