import { describe, it, expect } from 'vitest';
import { parseStrictTimeInput, to12HourTimeInput } from '@/lib/appointmentTime';

/**
 * The Preferred Time field on the client booking form is a typed `h:mm` input plus a separate AM/PM
 * selector, rather than a fixed list of business-hour slots.
 *
 * These two functions are duplicated VERBATIM in Android's `AppointmentsScreen.kt`
 * (`to12HourTimeInput()` / `parseStrictTimeInput()`) with **no build-time link between the
 * platforms** -- the same arrangement as `passwordPolicy.ts` / `PasswordPolicy.kt` and
 * `glbValidation.ts` / `GlbValidation.kt`. These assertions are that link. If the rules change on
 * one side, change them here in the same pass.
 *
 * The strictness is the point. `normalizeTimeValue()` inside the component stays deliberately
 * lenient because it parses freeform chatbot text ("8pm", "14:00") on the auto-submit path;
 * `parseStrictTimeInput()` gates a manual click and must REFUSE an ambiguous entry rather than
 * guess at it -- reusing the lenient parser here would read a bare hour with no meridiem as if it
 * were already 24-hour.
 */
describe('to12HourTimeInput', () => {
  it('splits a morning time into 12-hour text and AM', () => {
    expect(to12HourTimeInput('09:30')).toEqual({ text: '9:30', isPm: false });
  });

  it('splits an afternoon time into 12-hour text and PM', () => {
    expect(to12HourTimeInput('14:05')).toEqual({ text: '2:05', isPm: true });
  });

  it('renders midnight as 12 AM, not 0', () => {
    expect(to12HourTimeInput('00:00')).toEqual({ text: '12:00', isPm: false });
  });

  it('renders noon as 12 PM, not 0 PM', () => {
    expect(to12HourTimeInput('12:00')).toEqual({ text: '12:00', isPm: true });
  });

  it('drops the leading zero on the hour but keeps it on the minute', () => {
    expect(to12HourTimeInput('08:05').text).toBe('8:05');
  });

  it('falls back to the 10:00 default rather than emitting NaN for junk', () => {
    expect(to12HourTimeInput('not-a-time')).toEqual({ text: '10:00', isPm: false });
  });

  it('clamps an out-of-range hour instead of producing a negative or >12 label', () => {
    expect(to12HourTimeInput('99:99')).toEqual({ text: '11:59', isPm: true });
  });
});

describe('parseStrictTimeInput', () => {
  it('converts a PM entry to the canonical 24-hour value', () => {
    expect(parseStrictTimeInput('2:30', true)).toBe('14:30');
  });

  it('converts an AM entry to the canonical 24-hour value', () => {
    expect(parseStrictTimeInput('9:00', false)).toBe('09:00');
  });

  it('maps 12 AM to midnight', () => {
    expect(parseStrictTimeInput('12:00', false)).toBe('00:00');
  });

  it('maps 12 PM to noon', () => {
    expect(parseStrictTimeInput('12:00', true)).toBe('12:00');
  });

  it('accepts a two-digit hour within 1-12', () => {
    expect(parseStrictTimeInput('11:45', true)).toBe('23:45');
  });

  it('tolerates surrounding whitespace', () => {
    expect(parseStrictTimeInput('  2:30  ', true)).toBe('14:30');
  });

  // The rejections are the reason this function exists -- each of these would have been silently
  // "helped" into a wrong appointment by the lenient parser.
  it('rejects a 24-hour hour, because AM/PM comes from the selector', () => {
    expect(parseStrictTimeInput('13:00', false)).toBeNull();
  });

  it('rejects hour 0, which is not a valid 12-hour hour', () => {
    expect(parseStrictTimeInput('0:30', false)).toBeNull();
  });

  it('rejects a single-digit minute rather than padding it', () => {
    expect(parseStrictTimeInput('2:3', true)).toBeNull();
  });

  it('rejects a minute above 59', () => {
    expect(parseStrictTimeInput('2:60', true)).toBeNull();
  });

  it('rejects an hour with no minutes at all', () => {
    expect(parseStrictTimeInput('2', true)).toBeNull();
  });

  it('rejects a leading zero on the hour, matching the 12-hour display style', () => {
    expect(parseStrictTimeInput('02:30', true)).toBeNull();
  });

  it('rejects an empty entry', () => {
    expect(parseStrictTimeInput('', false)).toBeNull();
  });

  it('rejects a meridiem typed into the field, which the selector owns', () => {
    expect(parseStrictTimeInput('2:30pm', true)).toBeNull();
  });
});

describe('the two are inverses for every valid canonical value', () => {
  it('round-trips all 1440 minutes of the day', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      for (let minute = 0; minute < 60; minute += 1) {
        const canonical = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
        const { text, isPm } = to12HourTimeInput(canonical);
        expect(parseStrictTimeInput(text, isPm)).toBe(canonical);
      }
    }
  });
});
