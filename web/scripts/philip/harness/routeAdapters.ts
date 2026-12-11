// How each client really calls Philip, so a golden item is posted the way the web widget
// (src/components/Chatbot.tsx sendToAgent) or installed Android v1.10.3
// (ChatbotScreen.kt buildChatPayload) would post it.

import type { GoldenItem, PhilipFixture, RouteResponse } from '../graders.mjs';

export type EvalRoute = 'chat' | 'mobile-agent';

/** Android's declared capabilities: ChatContract.kt ACTION_NAMES / NAV_TARGETS (Philview-Mobile). */
export const ANDROID_ACTION_NAMES = [
  'filter_properties',
  'clear_property_filters',
  'set_view_mode',
  'show_property',
  'close_property',
  'schedule_appointment',
  'submit_appointment',
  'reset_appointment_form',
  'toggle_appointment_form',
  'cancel_appointment',
  'dismiss_appointment',
  'view_confirmed_property',
  'open_ar_view',
  'show_balance',
  'show_responses',
  'show_company_details',
  'escalate_inquiry',
  'reschedule_appointment',
] as const;

export const ANDROID_NAV_TARGETS = [
  'dashboard',
  'properties',
  'appointments',
  'balance',
  'company',
  'menu',
  'notifications',
  'image_search',
  'ar_viewer',
] as const;

export interface BuildRequestOptions {
  /** 'always' mirrors the real clients (both chat surfaces require a signed-in customer). */
  auth: 'always' | 'required-only';
  /** Installed Android v1.10.3 sends the current message as the last history item too. */
  androidDuplicateMessage: boolean;
  sessionId: string;
}

export function buildRequestBody(route: EvalRoute, item: GoldenItem, fixture: PhilipFixture, options: BuildRequestOptions) {
  const turns = item.turns;
  const message = turns[turns.length - 1].content;
  const prior = turns.slice(0, -1).map((t) => ({ role: t.role, content: t.content }));
  const signedIn = options.auth === 'always' || item.signedIn;
  const idToken = signedIn ? fixture.customer.idToken : undefined;
  const user = fixture.customer.user;

  if (route === 'chat') {
    return {
      message,
      user: signedIn ? { role: user.role, name: user.name, email: user.email } : null,
      history: prior,
      ...(idToken ? { idToken } : {}),
      sessionId: options.sessionId,
    };
  }
  const history = options.androidDuplicateMessage ? [...prior, { role: 'user' as const, content: message }] : prior;
  return {
    message,
    user: { name: user.name, email: user.email, role: 'client' },
    history,
    ...(idToken ? { idToken } : {}),
    sessionId: options.sessionId,
    appState: { currentRoute: 'chatbot', timestamp: Date.now() },
    capabilities: { actions: [...ANDROID_ACTION_NAMES], navTargets: [...ANDROID_NAV_TARGETS] },
  };
}

/** The reply envelope both routes return, read defensively. */
export function readResponse(body: unknown): RouteResponse {
  if (!body || typeof body !== 'object') return {};
  const record = body as Record<string, unknown>;
  return {
    reply: typeof record.reply === 'string' ? record.reply : undefined,
    action: record.action && typeof record.action === 'object' ? (record.action as RouteResponse['action']) : undefined,
    actions: Array.isArray(record.actions) ? (record.actions as RouteResponse['actions']) : undefined,
    degraded: record.degraded === true,
  };
}
