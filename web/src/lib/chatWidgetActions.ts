import { requiresAutoSubmitConfirmation, requiresEscalationConfirmation, requiresRescheduleConfirmation, type ChatAction, type ClientActionName } from '@/types/actions';
import { buildCompanyChatSummary } from '@/lib/companyInfo';
import { findFaqAnswer } from '@/lib/knowledgeBase';

/**
 * QA #19: shown under every Philip reply that came from a keyword router rather than the model --
 * the routes' `degraded: true` (no API key, or the provider failed) and this widget's own
 * `fallbackCommand()` (the request never got an answer). It replaces a 10px "Limited mode" label
 * whose only explanation was a hover tooltip, invisible on touch.
 *
 * Plain language on purpose, and it must never imply that anything was approved or done:
 * confirmation gates are untouched by degraded mode. **MIRRORED ON ANDROID** as the same literal,
 * pinned by a test on each side -- change both in the same pass.
 */
export const PHILIP_BASIC_MODE_NOTICE =
  "Philip's smart replies aren't available right now, so this is a simpler answer. Please try again later, or ask our team.";

/**
 * QA #19: a 5xx from `/api/chat` means the route itself failed (a crash, a timeout in front of
 * it) -- the same situation as a network failure, so it takes the same local `fallbackCommand()`
 * and the same notice. 4xx answers (400 empty message, 429 rate limit) carry their own `reply`
 * and are shown as they are.
 */
export function isChatServerFailure(status: number): boolean {
  return status >= 500 && status <= 599;
}

const AUTO_EXECUTE_CLIENT_ACTIONS: ClientActionName[] = [
  'filter_properties',
  'clear_property_filters',
  'set_view_mode',
  'show_property',
  'close_property',
  'schedule_appointment',
  'submit_appointment',
  'reset_appointment_form',
  'toggle_appointment_form',
  'show_balance',
  'show_responses',
  'show_company_details',
  'view_confirmed_property',
  'open_ar_view',
];

const CONFIRMATION_CLIENT_ACTIONS = new Set<ClientActionName>([
  'cancel_appointment',
  'dismiss_appointment',
  'escalate_inquiry',
  'reschedule_appointment',
]);

export function shouldConfirmAction(action: ChatAction): boolean {
  if (
    requiresAutoSubmitConfirmation(action) ||
    requiresEscalationConfirmation(action) ||
    requiresRescheduleConfirmation(action)
  )
    return true;
  if (action.requiresConfirmation === false) return false;
  if (action.requiresConfirmation === true) return true;
  if (action.type === 'navigate') return false;
  if (action.type === 'client' && CONFIRMATION_CLIENT_ACTIONS.has(action.name)) {
    return true;
  }
  if (action.type === 'client' && AUTO_EXECUTE_CLIENT_ACTIONS.includes(action.name)) {
    return false;
  }
  return true;
}

export function describeAction(action: ChatAction): string {
  if (action.type === 'logout') return 'sign you out';
  if (action.type === 'navigate') return `open ${action.target}`;
  switch (action.name) {
    case 'filter_properties':
      return 'open the properties list';
    case 'clear_property_filters':
      return 'clear property filters';
    case 'set_view_mode':
      return 'switch the property view';
    case 'show_property':
      return 'open a property detail card';
    case 'schedule_appointment':
      return 'open the appointment request form';
    case 'close_property':
      return 'close the property details';
    case 'submit_appointment':
      return 'submit the appointment request';
    case 'reset_appointment_form':
      return 'clear the appointment form';
    case 'toggle_appointment_form':
      return 'toggle the appointment form';
    case 'cancel_appointment':
      return 'cancel a pending appointment';
    case 'dismiss_appointment':
      return 'remove an appointment from the list';
    case 'view_confirmed_property':
      return 'open the viewing confirmation';
    case 'open_ar_view':
      return 'open the AR viewing prompt';
    case 'show_balance':
      return 'open your balance page';
    case 'show_responses':
      return 'open appointment responses and updates';
    case 'show_company_details':
      return 'open company details';
    case 'escalate_inquiry':
      return 'send this to our team';
    case 'reschedule_appointment':
      return 'reschedule your appointment';
    case 'save_property':
      return 'save this property';
    case 'unsave_property':
      return 'remove this property from Saved Properties';
    case 'request_document':
      return 'request a copy of this document';
    case 'mark_notifications_read':
      return 'mark your notifications as read';
    default:
      return 'continue';
  }
}

export function describeScheduleAppointmentConfirmation(payload: Record<string, unknown>): string {
  const type = typeof payload.type === 'string' ? payload.type : 'appointment';
  const date = typeof payload.date === 'string' ? payload.date : 'an unspecified date';
  const time = typeof payload.time === 'string' ? payload.time : 'an unspecified time';
  const property =
    payload.noProperty === true
      ? 'no property selected'
      : typeof payload.propertyName === 'string'
        ? payload.propertyName
        : null;
  const contact =
    typeof payload.contact === 'string' && payload.contact ? ` (contact: ${payload.contact})` : '';
  return `book a ${type} on ${date} at ${time}${property ? ` for ${property}` : ''}${contact}`;
}

export function fallbackCommand(input: string): { reply: string; action?: ChatAction } {
  const text = input.toLowerCase();
  const baseReply =
    'I can help with properties, appointments, balances, and company details. If this is outside real estate, I can connect you with the team.';
  const companyDetails = buildCompanyChatSummary();
  const summary =
    'Summary: Philstar Marketing & Development Inc. (PMDI), established in 1986, develops residential, commercial, and industrial real estate. Philview is its customer platform for Malolos Heights Estate, with listings, viewing requests and account balance tracking for customers.';

  if (
    text.includes('company') ||
    text.includes('contact') ||
    text.includes('address') ||
    text.includes('phone') ||
    text.includes('email')
  ) {
    return {
      reply: companyDetails,
      action: {
        type: 'client',
        name: 'show_company_details',
        description: 'open the company details page',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('summary') || text.includes('overview')) {
    return { reply: summary };
  }
  if (
    text.includes('talk to a human') ||
    text.includes('speak to a human') ||
    text.includes('talk to someone') ||
    text.includes('speak to someone') ||
    text.includes('real person') ||
    text.includes('human agent') ||
    text.includes('live agent') ||
    text.includes('connect me with') ||
    text.includes('connect me to') ||
    text.includes('speak with a broker') ||
    text.includes('talk to a broker') ||
    text.includes('speak with an accountant') ||
    text.includes('talk to an accountant') ||
    text.includes('speak with marketing') ||
    text.includes('talk to marketing') ||
    text.includes('customer service representative') ||
    text.includes('speak to a representative')
  ) {
    let department: 'broker' | 'accountant' | 'marketing' = 'broker';
    if (
      text.includes('accountant') ||
      text.includes('financial') ||
      text.includes('quotation') ||
      text.includes('payment') ||
      text.includes('balance')
    ) {
      department = 'accountant';
    } else if (text.includes('venue') || text.includes('event') || text.includes('marketing')) {
      department = 'marketing';
    }
    const teamLabel = department === 'accountant' ? 'accounting' : department === 'marketing' ? 'marketing' : 'broker';
    return {
      reply: `I'll connect you with our ${teamLabel} team.`,
      action: {
        type: 'client',
        name: 'escalate_inquiry',
        payload: { message: input, department },
        description: `send this to our ${teamLabel} team`,
        requiresConfirmation: true,
      },
    };
  }
  if (
    text.includes('faq') ||
    text.includes('frequently asked') ||
    text.includes('how do i use') ||
    text.includes('how to use this app') ||
    text.includes('how does this app work')
  ) {
    return {
      reply: 'I can open Frequently Asked Questions for you.',
      action: {
        type: 'navigate',
        target: 'faqs',
        description: 'open Frequently Asked Questions',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('logout') || text.includes('sign out')) {
    return {
      reply: 'I can sign you out.',
      action: { type: 'logout', description: 'sign you out', requiresConfirmation: true },
    };
  }
  if (text.includes('cancel') && text.includes('appointment')) {
    return {
      reply: 'I can cancel a pending appointment.',
      action: {
        type: 'client',
        name: 'cancel_appointment',
        payload: {},
        description: 'cancel a pending appointment',
        requiresConfirmation: true,
      },
    };
  }
  if (text.includes('map view')) {
    return {
      reply: 'Switching to map view.',
      action: {
        type: 'client',
        name: 'set_view_mode',
        payload: { mode: 'map' },
        description: 'switch to map view',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('grid view')) {
    return {
      reply: 'Switching to grid view.',
      action: {
        type: 'client',
        name: 'set_view_mode',
        payload: { mode: 'grid' },
        description: 'switch to grid view',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('clear filters') || text.includes('reset filters')) {
    return {
      reply: 'Clearing the property filters.',
      action: {
        type: 'client',
        name: 'clear_property_filters',
        description: 'clear property filters',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('expand form')) {
    return {
      reply: 'Expanding the appointment form.',
      action: {
        type: 'client',
        name: 'toggle_appointment_form',
        payload: { expanded: true },
        description: 'expand the appointment form',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('minimize form') || text.includes('collapse form')) {
    return {
      reply: 'Minimizing the appointment form.',
      action: {
        type: 'client',
        name: 'toggle_appointment_form',
        payload: { collapsed: true },
        description: 'minimize the appointment form',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('submit appointment') || text.includes('request appointment')) {
    return {
      reply: 'Submitting your appointment request.',
      action: {
        type: 'client',
        name: 'submit_appointment',
        description: 'submit the appointment request',
        requiresConfirmation: false,
      },
    };
  }
  // Reschedule (checked before the generic appointment/schedule branch below, since
  // "reschedule" contains "schedule" as a substring).
  if (
    text.includes('reschedule') ||
    (text.includes('move') && text.includes('appointment')) ||
    (text.includes('change') && text.includes('appointment'))
  ) {
    return {
      reply: "I can move your appointment to the new date/time you'd like.",
      action: {
        type: 'client',
        name: 'reschedule_appointment',
        payload: {},
        description: 'reschedule your appointment',
        requiresConfirmation: true,
      },
    };
  }
  if (text.includes('appointment') || text.includes('schedule')) {
    // Only the first matching branch ever runs here, so a compound request like "show me
    // Villa Hasen and schedule a viewing" silently drops the property half (Gap Register
    // Q10). Flag the narrow "show me" case only, to avoid false-positiving on plain
    // "schedule a viewing for a property" requests.
    const alsoWantsPropertyView = text.includes('show me');
    return {
      reply: alsoWantsPropertyView
        ? "Opening the appointment form. I can only act on one request at a time here — ask me to show that property separately and I'll pull it up."
        : 'Opening the appointment form.',
      action: {
        type: 'client',
        name: 'schedule_appointment',
        payload: {},
        description: 'open the appointment request form',
        requiresConfirmation: false,
      },
    };
  }
  // Knowledge base (official FAQ) answers — after the action intents above so
  // forms/buttons win, before the coarse balance/property catch-alls below.
  // Same precedence as the server-side routers (chat + mobile-agent).
  const faqAnswer = findFaqAnswer(input);
  if (faqAnswer) {
    return { reply: faqAnswer };
  }
  if (text.includes('balance')) {
    return {
      reply: 'I can show your account balance.',
      action: {
        type: 'client',
        name: 'show_balance',
        description: 'open your balance page',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('response') || text.includes('update')) {
    return {
      reply: 'I can show your appointment responses and updates.',
      action: {
        type: 'client',
        name: 'show_responses',
        description: 'open appointments and jump to responses',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('property') || text.includes('browse')) {
    return {
      reply: 'I can open the properties list.',
      action: {
        type: 'client',
        name: 'filter_properties',
        payload: {},
        description: 'open properties to browse listings',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('detail') || text.includes('skyline') || text.includes('garden') || text.includes('metro')) {
    return {
      reply: 'I can open a property detail card for you.',
      action: {
        type: 'client',
        name: 'show_property',
        payload: { query: input },
        description: 'open the matching property details',
        requiresConfirmation: false,
      },
    };
  }
  if (text.includes('dashboard')) {
    return {
      reply: 'I can take you back to your dashboard.',
      action: {
        type: 'navigate',
        target: 'dashboard',
        description: 'open your dashboard',
        requiresConfirmation: false,
      },
    };
  }
  return { reply: baseReply };
}
