export const CLIENT_ACTION_NAMES = [
  "filter_properties",
  "clear_property_filters",
  "set_view_mode",
  "show_property",
  "close_property",
  "schedule_appointment",
  "submit_appointment",
  "reset_appointment_form",
  "toggle_appointment_form",
  "cancel_appointment",
  "dismiss_appointment",
  "view_confirmed_property",
  "open_ar_view",
  "show_balance",
  "show_responses",
  "show_company_details",
  "escalate_inquiry",
  "reschedule_appointment",
] as const;

/**
 * What Philip's CODE can ask a client to do (src/lib/philip/instant.ts, 2026-10-31). Kept out of
 * CLIENT_ACTION_NAMES on purpose: that list is printed into the model's prompt, and these never are.
 * Android declares its own in `capabilities.instantActions`, so an older APK is never sent one.
 */
export const INSTANT_ACTION_NAMES = [
  "save_property",
  "unsave_property",
  "request_document",
  "mark_notifications_read",
] as const;

export type InstantActionName = typeof INSTANT_ACTION_NAMES[number];
export type ClientActionName = typeof CLIENT_ACTION_NAMES[number] | InstantActionName;

export type FilterPropertiesPayload = {
  query?: string;
  location?: string;
  type?: string;
  category?: string;
  status?: string;
  viewMode?: "grid" | "map";
};

export type ShowPropertyPayload = {
  propertyId?: string;
  propertyName?: string;
  query?: string;
  location?: string;
};

export type ScheduleAppointmentPayload = {
  propertyId?: string;
  propertyName?: string;
  query?: string;
  date?: string;
  time?: string;
  type?: string;
  notes?: string;
  contact?: string;
  noProperty?: boolean;
  autoSubmit?: boolean;
};

export type CancelAppointmentPayload = {
  appointmentId?: string;
  propertyName?: string;
  date?: string;
  time?: string;
};

export type DismissAppointmentPayload = {
  appointmentId?: string;
};

export type SetViewModePayload = {
  mode?: "grid" | "map";
  viewMode?: "grid" | "map";
};

export type ViewConfirmedPropertyPayload = { appointmentId?: string };
export type OpenArViewPayload = { appointmentId?: string };

export type EscalateInquiryPayload = {
  message?: string;
  department?: "broker" | "accountant" | "marketing";
  propertyId?: string;
  propertyName?: string;
};

export type RescheduleAppointmentPayload = {
  appointmentId?: string;
  propertyName?: string;
  date?: string;
  time?: string;
  newDate?: string;
  newTime?: string;
};

export type ClientAction = {
  type: "client";
  name: ClientActionName;
  payload?: Record<string, unknown>;
  description?: string;
  requiresConfirmation?: boolean;
  actionId?: string;
};

export type ClientActionPayloadMap = {
  filter_properties: FilterPropertiesPayload;
  show_property: ShowPropertyPayload;
  schedule_appointment: ScheduleAppointmentPayload;
  cancel_appointment: CancelAppointmentPayload;
  dismiss_appointment: DismissAppointmentPayload;
  set_view_mode: SetViewModePayload;
  view_confirmed_property: ViewConfirmedPropertyPayload;
  open_ar_view: OpenArViewPayload;
  escalate_inquiry: EscalateInquiryPayload;
  reschedule_appointment: RescheduleAppointmentPayload;
};

export type ChatAction =
  | {
      type: "navigate";
      target: string;
      payload?: Record<string, unknown>;
      description?: string;
      requiresConfirmation?: boolean;
      actionId?: string;
    }
  | { type: "logout"; description?: string; requiresConfirmation?: boolean; actionId?: string }
  | ClientAction;

export type AppointmentPrefill = {
  propertyId?: string;
  date?: string;
  time?: string;
  autoSubmit?: boolean;
  nonce?: string;
  cancel?: {
    appointmentId?: string;
    propertyName?: string;
    date?: string;
    time?: string;
  };
} | null;

export function requiresAutoSubmitConfirmation(action: {
  type: string;
  name?: string;
  payload?: Record<string, unknown> | null;
}): boolean {
  return (
    action.type === 'client' &&
    action.name === 'schedule_appointment' &&
    action.payload?.autoSubmit === true
  );
}

// escalate_inquiry sends a message to human staff on the customer's behalf and creates a
// permanent Firestore record — always confirm first, unconditionally, the same hard-override
// treatment as schedule_appointment's autoSubmit (the LLM cannot self-declare its way out).
export function requiresEscalationConfirmation(action: {
  type: string;
  name?: string;
}): boolean {
  return action.type === 'client' && action.name === 'escalate_inquiry';
}

// reschedule_appointment atomically rewrites a real Firestore appointment doc — same hard-override
// treatment as escalate_inquiry and schedule_appointment's autoSubmit (the LLM cannot self-declare
// its way out by setting requiresConfirmation: false).
export function requiresRescheduleConfirmation(action: {
  type: string;
  name?: string;
}): boolean {
  return action.type === 'client' && action.name === 'reschedule_appointment';
}

// Gap Register Q12 symptom (1): on multi-action replies, the model doesn't reliably follow the
// prompt's "phrase each action by its own status" rule — a still-pending, confirmation-gated
// action can come back described in completed-past-tense language ("Your viewing has been
// scheduled...", "I've scheduled a viewing...") even though nothing has executed yet. Prompt-only
// enforcement has been live-tested repeatedly (2026-07-24 through 2026-08-04) and never reaches
// 100% adherence, so this is a deterministic safety net for the specific phrasings actually
// observed in production/live-testing — not a general-purpose NLU claim detector, and not a
// substitute for the prompt rule (which stays, since it prevents most cases before this ever runs).
// Scoped to genuinely multi-action replies only; a lone action's phrasing is B24's (closed) territory.
const PENDING_ACTION_VERBS: Record<string, string> = {
  scheduled: 'schedule',
  booked: 'book',
  cancelled: 'cancel',
  canceled: 'cancel',
  rescheduled: 'reschedule',
  dismissed: 'dismiss',
};
const PENDING_VERB_GROUP = Object.keys(PENDING_ACTION_VERBS).join('|');
const COMPLETED_CLAIM_REWRITES: Array<{ regex: RegExp; toOffer: (verb: string) => string }> = [
  // "I've scheduled" / "I have booked" -> "I can schedule" / "I can book"
  {
    regex: new RegExp(`\\b(?:i've|i have)\\s+(${PENDING_VERB_GROUP})\\b`, 'gi'),
    toOffer: (verb) => `I can ${PENDING_ACTION_VERBS[verb.toLowerCase()] ?? verb}`,
  },
  // "has/have been scheduled" -> "can be scheduled"
  {
    regex: new RegExp(`\\bhas\\s+been\\s+(${PENDING_VERB_GROUP})\\b`, 'gi'),
    toOffer: (verb) => `can be ${verb}`,
  },
  {
    regex: new RegExp(`\\bhave\\s+been\\s+(${PENDING_VERB_GROUP})\\b`, 'gi'),
    toOffer: (verb) => `can be ${verb}`,
  },
];

export function guardPrematureCompletionClaims(
  reply: string,
  actions: Array<{ requiresConfirmation?: boolean }> | null | undefined
): string {
  if (!reply || !Array.isArray(actions) || actions.length < 2) return reply;
  if (!actions.some((action) => action?.requiresConfirmation === true)) return reply;

  let result = reply;
  for (const { regex, toOffer } of COMPLETED_CLAIM_REWRITES) {
    result = result.replace(regex, (_match, verb: string) => toOffer(verb));
  }
  return result;
}
