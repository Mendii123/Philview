import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CHAT_TITLE_MAX_LENGTH,
  CURRENT_CHAT_SESSION_ID,
  PAST_CONVERSATIONS_MAX,
  conversationTitle,
  hasCustomerMessages,
} from '@/lib/chatRetention';
import {
  APPOINTMENT_NOT_SENT_HINT,
  announceAction,
  appointmentRequestSentNote,
  chatDateLabel,
  chatPageLabel,
  chatTimeLabel,
  clientActionPage,
  isActionAnnouncement,
} from '@/lib/chatAnnouncements';
import { CLIENT_ACTION_NAMES, type ChatAction } from '@/types/actions';

const bot = (text: string) => ({ isBot: true, text });
const me = (text: string) => ({ isBot: false, text });
const src = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('past Philip conversations (Bench 2026-10-02) — the same literals are pinned in Android', () => {
  it('keeps the active conversation at chat_sessions/current, so older APKs keep working', () => {
    expect(CURRENT_CHAT_SESSION_ID).toBe('current');
    expect(CHAT_TITLE_MAX_LENGTH).toBe(60);
    expect(PAST_CONVERSATIONS_MAX).toBe(50);
  });

  it('a greeting alone is not worth keeping; one customer message is', () => {
    expect(hasCustomerMessages([bot('Hello!')])).toBe(false);
    expect(hasCustomerMessages([bot('Hello!'), me('   ')])).toBe(false);
    expect(hasCustomerMessages([bot('Hello!'), me('Hi')])).toBe(true);
  });

  it('names a conversation after the first customer message, on one line, cut to 60', () => {
    expect(conversationTitle([bot('Hello!'), me('  Show me\n  houses  '), me('later')])).toBe('Show me houses');
    const long = conversationTitle([me('x'.repeat(80))]);
    expect(long).toHaveLength(CHAT_TITLE_MAX_LENGTH);
    expect(long.endsWith('…')).toBe(true);
    expect(conversationTitle([bot('Hello!')])).toBe('Conversation');
  });
});

describe('announceAction — every action says where it is taking the customer', () => {
  it('names the page for a navigation', () => {
    expect(announceAction({ type: 'navigate', target: 'balance' })).toBe('Taking you to your Balance.');
    expect(announceAction({ type: 'navigate', target: 'myProperties' })).toBe('Taking you to My Properties.');
    expect(announceAction({ type: 'logout' })).toBe('Signing you out.');
  });

  it('spells out a target it has no label for instead of hiding it', () => {
    expect(chatPageLabel('somethingNew')).toBe('something New');
  });

  it('names the property and the page for show_property', () => {
    expect(
      announceAction({ type: 'client', name: 'show_property', payload: { query: 'Villa Hasen', propertyId: 'abc' } }),
    ).toBe("Opening Villa Hasen's details page.");
    expect(announceAction({ type: 'client', name: 'show_property', payload: { query: 'Villa Hasen' } })).toBe(
      "Opening Villa Hasen's details page.",
    );
    expect(announceAction({ type: 'client', name: 'show_property', payload: {} })).toBe(
      "Opening the property's details page.",
    );
  });

  it('says why it is going to Appointments, and which filter it applies', () => {
    expect(announceAction({ type: 'client', name: 'toggle_appointment_form', payload: {} })).toBe(
      'Taking you to Appointments to open the booking form.',
    );
    expect(announceAction({ type: 'client', name: 'filter_properties', payload: { location: 'Malolos' } })).toBe(
      'Taking you to Browse Properties to show properties in Malolos.',
    );
  });

  it('every client action names a page, and every announcement is recognised as one', () => {
    for (const name of CLIENT_ACTION_NAMES) {
      const line = announceAction({ type: 'client', name, payload: {} } as ChatAction);
      expect(line, name).toMatch(name === 'show_property' ? /^Opening .+'s details page\.$/ : /^Taking you to .+\.$/);
      expect(isActionAnnouncement(line), name).toBe(true);
      expect(clientActionPage(name), name).toMatch(/^(properties|appointments|balance|company|dashboard)$/);
    }
  });

  // Bench, 2026-10-02 (critical): after "yes", Philip filled the form, sent the request and said
  // nothing. The two outcomes of one action are announced differently, and the result is reported.
  it('says whether a booking is SENT or only filled in', () => {
    expect(
      announceAction({ type: 'client', name: 'schedule_appointment', payload: { autoSubmit: true } }),
    ).toBe('Taking you to Appointments to send your appointment request.');
    expect(announceAction({ type: 'client', name: 'schedule_appointment', payload: {} })).toBe(
      'Taking you to Appointments to fill in the booking form. Nothing is sent until you press Request Appointment.',
    );
    expect(APPOINTMENT_NOT_SENT_HINT).toBe('Nothing is sent until you press Request Appointment.');
  });

  it('reports a saved request in plain words, as a request that is still pending', () => {
    const note = appointmentRequestSentNote({
      type: 'Residential Consultation',
      propertyName: 'Villa Hasen',
      date: '2026-10-20',
      time: '14:00',
    });
    expect(note).toBe(
      'Your appointment request has been sent: Residential Consultation for Villa Hasen on October 20, 2026 at 2:00 PM. ' +
        'It is pending until our team confirms it. You can see it under Pending appointments.',
    );
    // Never claims it is booked or confirmed: staff confirm (no autonomous approval).
    expect(note).not.toMatch(/\b(booked|confirmed|scheduled)\b/i);
    // It is Philip's own statement of fact, so it stays in the history the model sees.
    expect(isActionAnnouncement(note)).toBe(false);
    // No property: the placeholder name is not printed.
    expect(
      appointmentRequestSentNote({ type: 'Residential Consultation', propertyName: 'Consultation', date: '2026-01-05', time: '09:30' }),
    ).toContain('Residential Consultation on January 5, 2026 at 9:30 AM.');
  });

  it('formats dates and times without a time zone shifting the day', () => {
    expect(chatDateLabel('2026-03-01')).toBe('March 1, 2026');
    expect(chatDateLabel('tomorrow')).toBe('tomorrow');
    expect(chatTimeLabel('00:05')).toBe('12:05 AM');
    expect(chatTimeLabel('12:00')).toBe('12:00 PM');
    expect(chatTimeLabel('23:59')).toBe('11:59 PM');
  });

  it('the dashboard reports every chat-sent request, success or failure, and the widget shows it', () => {
    const dashboard = src('src/components/dashboards/ClientDashboard.tsx');
    expect(dashboard).toMatch(/tellPhilipChat\(appointmentRequestSentNote\(newAppointment\)\)/);
    expect(dashboard).toMatch(/if \(silent\) tellPhilipChat\(APPOINTMENT_REQUEST_FAILED_NOTE\)/);
    expect(dashboard).toMatch(/tellPhilipChat\(APPOINTMENT_FORM_ONLY_NOTE\)/);
    expect(src('src/components/Chatbot.tsx')).toMatch(/addEventListener\(PHILIP_NOTE_EVENT, showNotes\)/);
  });

  // Three ways a CONFIRMED booking was lost when the reply also opened a page (2026-10-02). Each
  // survives the navigation's remount by being written to module state, and the dashboard waits for
  // the real property list before it matches a name.
  it('a confirmed action survives the navigation that goes with it', () => {
    const chatbot = src('src/components/Chatbot.tsx');
    expect(chatbot).toMatch(/let persistedPendingByUser: PersistedPending \| null = null/);
    expect(chatbot).toMatch(/rememberPending\(\{ pendingAction: action \}\);\s*setPendingActionState\(action\)/);
    const shell = src('src/components/AppShell.tsx');
    expect(shell).toMatch(/useState<ClientAction \| null>\(\(\) => persistedClientAction\)/);
    expect(shell).toMatch(/persistedClientAction = action;\s*setClientActionState\(action\)/);
    const dashboard = src('src/components/dashboards/ClientDashboard.tsx');
    expect(dashboard).toMatch(/\[isLoadingProperties, setIsLoadingProperties\] = useState\(true\)/);
    expect(dashboard).toMatch(/\[isLoadingAppointments, setIsLoadingAppointments\] = useState\(true\)/);
  });

  it('does not mistake an ordinary Philip reply for an announcement', () => {
    expect(isActionAnnouncement("Opening hours are 8 to 5.")).toBe(false);
    expect(isActionAnnouncement('Here are the details for Villa Hasen.')).toBe(false);
  });

  it('AppShell navigates with the same mapping the announcement names', () => {
    const shell = src('src/components/AppShell.tsx');
    expect(shell).toMatch(/const targetPage = clientActionPage\(action\.name\)/);
    // and the mapping lives in a types-only module, so AppShell does not pull the FAQ base into `/`
    expect(src('src/lib/chatAnnouncements.ts')).not.toMatch(/^import (?!type )/m);
  });

  // DELIBERATE CHANGE (Philip Grounded Core Plan, Phase 1): both routes now share ONE history
  // normaliser, src/lib/philip/history.ts, instead of two byte-identical copies; the filter moved there.
  it('both chat routes leave announcements out of the history sent to the model', () => {
    expect(src('src/lib/philip/history.ts')).toMatch(/isActionAnnouncement\(content\)/);
    for (const route of ['src/app/api/chat/route.ts', 'src/app/api/mobile-agent/route.ts']) {
      expect(src(route), route).toMatch(/preparePhilipTurn\(/);
      expect(src('src/lib/philip/prepare.ts')).toMatch(/normalizeHistory\(input\.rawHistory/);
    }
  });
});
