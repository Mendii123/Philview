import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIENT_ACTION_NAMES, INSTANT_ACTION_NAMES } from '@/types/actions';

/**
 * Q49 — Philip's client-action inventory is hand-kept in FIVE places and nothing compared them.
 *
 * The 18 action names exist twice in full (`CLIENT_ACTION_NAMES` in src/types/actions.ts, and a
 * separate `CLIENT_ACTIONS` in mobile-agent/route.ts feeding its Zod `z.enum`), and the
 * confirmation-gated subset `CONFIRMATION_CLIENT_ACTIONS` exists three times (chat/route.ts,
 * mobile-agent/route.ts, chatWidgetActions.ts).
 *
 * The two failure modes this catches, neither of which shows up as a build or type error:
 *   - An action added to CLIENT_ACTION_NAMES only -> web accepts it, the mobile route's Zod enum
 *     REJECTS it. Same assistant, different capabilities per platform.
 *   - A confirmation set changed in one place only -> when the model leaves `requiresConfirmation`
 *     unset, the same action is confirmed on one platform and auto-executed on the other. That is
 *     the "no autonomous AI approvals" thesis constraint failing on exactly one platform.
 *
 * This is the shape the 20-message history cap already drifted in: web moved, Android stayed at 8.
 *
 * Why source TEXT and not imports: the two route modules pull in firebase-admin, @huggingface and
 * the MCP SDK at module scope, so importing them here would need the whole server env. The rules
 * suites (storageRules, wishlistRules, ...) already establish reading a file and asserting on its
 * text for exactly this reason — no build-time link exists, so the test IS the link.
 *
 * If the duplication is ever removed (mobile-agent importing CLIENT_ACTION_NAMES, one exported
 * CONFIRMATION_CLIENT_ACTIONS), delete the corresponding case here rather than weakening it.
 */

function source(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8');
}

/** Pulls the string literals out of a named `const X = [ ... ]` array declaration. */
function arrayLiterals(src: string, name: string): string[] {
  const start = src.indexOf(`const ${name} = [`);
  if (start === -1) throw new Error(`${name} array not found`);
  const end = src.indexOf(']', start);
  // camelCase too: page ids like "myProperties" (Q84, 2026-10-05).
  return (src.slice(start, end).match(/["']([a-zA-Z_]+)["']/g) ?? []).map((s) => s.slice(1, -1));
}

/** Pulls the string literals out of a named `const X = new Set(...)` declaration. */
function setLiterals(src: string, name: string): string[] {
  const start = src.indexOf(`const ${name} = new Set`);
  if (start === -1) throw new Error(`${name} set not found`);
  const end = src.indexOf(']', start);
  return (src.slice(start, end).match(/["']([a-z_]+)["']/g) ?? []).map((s) => s.slice(1, -1));
}

const MOBILE_ROUTE = 'src/app/api/mobile-agent/route.ts';
const CHAT_ROUTE = 'src/app/api/chat/route.ts';
const WIDGET_ACTIONS = 'src/lib/chatWidgetActions.ts';

// Android's ChatContract.INSTANT_ACTION_NAMES pins the same list: change both in one pass.
describe('code-only actions', () => {
  it('stay out of the list printed into the model prompt', () => {
    expect([...INSTANT_ACTION_NAMES]).toEqual(['save_property', 'unsave_property', 'request_document', 'mark_notifications_read']);
    for (const name of INSTANT_ACTION_NAMES) expect(CLIENT_ACTION_NAMES as readonly string[]).not.toContain(name);
  });
});

describe('client action name lists stay in step (Q49)', () => {
  it('has 18 canonical action names', () => {
    expect(CLIENT_ACTION_NAMES).toHaveLength(18);
    expect(new Set(CLIENT_ACTION_NAMES).size).toBe(18);
  });

  it("mobile-agent's CLIENT_ACTIONS matches CLIENT_ACTION_NAMES exactly, in order", () => {
    // Order matters as much as membership: this list feeds a Zod z.enum, and a name present here
    // but absent from the canonical list would be accepted by Android and rejected by web.
    expect(arrayLiterals(source(MOBILE_ROUTE), 'CLIENT_ACTIONS')).toEqual([...CLIENT_ACTION_NAMES]);
  });
});

describe('confirmation-gated subsets stay in step (Q49)', () => {
  const expected = ['cancel_appointment', 'dismiss_appointment', 'escalate_inquiry', 'reschedule_appointment'];

  it.each([
    ['chat/route.ts', CHAT_ROUTE],
    ['mobile-agent/route.ts', MOBILE_ROUTE],
    ['chatWidgetActions.ts', WIDGET_ACTIONS],
  ])('%s CONFIRMATION_CLIENT_ACTIONS holds the same four names', (_label, path) => {
    expect(setLiterals(source(path), 'CONFIRMATION_CLIENT_ACTIONS').sort()).toEqual([...expected].sort());
  });

  it('every confirmation-gated name is a real action name', () => {
    for (const name of expected) {
      expect(CLIENT_ACTION_NAMES).toContain(name as (typeof CLIENT_ACTION_NAMES)[number]);
    }
  });
});

/**
 * Navigation targets, and the contract Android declares.
 *
 * On /api/mobile-agent the CLIENT's `capabilities` override the route's own lists, so Android's two
 * lists (`CHAT_ACTION_NAMES` / `CHAT_NAV_TARGETS` in the mobile repo's `util/ChatContract.kt`) are the
 * real contract for the phone. No test here can read Kotlin, so the arrangement is the one
 * `passwordPolicy.ts` uses: the SAME literals are pinned on both sides — here, and in the mobile repo's
 * `ChatContractTest.kt`. Change a list and both tests must change in the same pass, which is the point.
 */
const ANDROID_ACTION_NAMES = [
  'filter_properties', 'clear_property_filters', 'set_view_mode', 'show_property', 'close_property',
  'schedule_appointment', 'submit_appointment', 'reset_appointment_form', 'toggle_appointment_form',
  'cancel_appointment', 'dismiss_appointment', 'view_confirmed_property', 'open_ar_view',
  'show_balance', 'show_responses', 'show_company_details', 'escalate_inquiry', 'reschedule_appointment',
];
const ANDROID_NAV_TARGETS = [
  'dashboard', 'properties', 'appointments', 'balance', 'company', 'menu', 'notifications',
  'image_search', 'ar_viewer', 'inquiries', 'documents', 'interiors', 'myProperties', 'wishlist',
];

describe('navigation targets and the Android contract', () => {
  it("pins the web chat route's nine targets (staff pages the phone does not have: inquiries, clients, events)", () => {
    expect(arrayLiterals(source(CHAT_ROUTE), 'NAV_TARGETS')).toEqual([
      'dashboard', 'properties', 'appointments', 'balance', 'inquiries', 'clients', 'events', 'company', 'faqs',
    ]);
  });

  it('the web chat prompt states its targets FROM the lists, not as a fourth hand-kept copy', () => {
    const chat = source(CHAT_ROUTE);
    expect(chat).toMatch(/Valid navigation targets: \$\{MODEL_NAV_TARGETS\.join/);
    // Every customer page in the route map is a model target (2026-10-04), with no hand list.
    expect(chat).toMatch(/MODEL_NAV_TARGETS[^=]*=\s*\[\.\.\.new Set<string>\(\[\.\.\.NAV_TARGETS, \.\.\.getRolePageIds\("client"\)\]\)\]/);
    expect(chat).not.toMatch(/Valid navigation targets: dashboard/);
  });

  it("pins the mobile route's fifteen targets", () => {
    expect(arrayLiterals(source(MOBILE_ROUTE), 'NAV_TARGETS')).toEqual([
      'dashboard', 'properties', 'appointments', 'balance', 'company', 'menu', 'notifications',
      'image_search', 'ar_viewer', 'inquiries', 'documents', 'interiors', 'myProperties', 'wishlist', 'faqs',
    ]);
  });

  it('Android declares every client action web knows, in the same order', () => {
    expect(ANDROID_ACTION_NAMES).toEqual([...CLIENT_ACTION_NAMES]);
  });

  it("Android declares the mobile route's targets minus faqs, which it reaches as `company`", () => {
    const mobile = arrayLiterals(source(MOBILE_ROUTE), 'NAV_TARGETS');
    expect(ANDROID_NAV_TARGETS).toEqual(mobile.filter((t) => t !== 'faqs'));
  });
});
