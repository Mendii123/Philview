import type { ReactNode } from 'react';
import { noticeToneHue, type NoticeTone } from '@/lib/statusColors';

/**
 * A notice — the survey direction's replacement for the tinted alert box.
 *
 * ## What it replaces, and why it is the same complaint as the status badge
 *
 * Six surfaces carried a variant of `border-amber-200 bg-amber-50 text-amber-900`: a pale wash
 * behind a mid-tone outline of the same hue, with darker text. Bench named that shape when he
 * rejected it on the status badge — *"the outline of the box is like a line and inside is lighter
 * color of the outline … i see it in almost every vibe coded app"* — and it is just as much a
 * generated-app tell on an alert as on a badge. The status fix removed it from three surfaces;
 * this removes it from the rest rather than leaving the app half-converted.
 *
 * ## The device
 *
 * Solid `bg-card` ground, the standard hairline rule, and a 3 px bar in the tone's hue. Colour
 * becomes a **mark** rather than a wash — the same move the status swatch made, and the same
 * device the site plan's "indicative only" note and the legal draft banner already use. It reads
 * at a glance without tinting a whole region of the page, and it keeps the notice on the same
 * ground as everything around it, which is what makes a set of panels look like one drawing.
 *
 * ## The tones are the status hues
 *
 * `NOTICE_TONE_HUES` points at `STATUS_HUES`, so green/amber/red mean the same thing on a banner
 * as on a parcel. A separate emerald/amber ramp for alerts was a second convention for a decision
 * the app had already made — exactly the duplication Q54 found four times over for property
 * status.
 *
 * `role="status"` for success and warning, `role="alert"` for error: an error interrupts a screen
 * reader, the other two are announced politely when it next settles. Both are LIVE regions, which
 * is right for a banner that appears in response to something. Pass `role="note"` for one that is
 * simply part of the page on load — the legal draft banner — so it is not announced as news.
 */
export function Notice({
  tone = 'warning',
  icon,
  title,
  children,
  role,
  className = '',
}: {
  tone?: NoticeTone;
  icon?: ReactNode;
  title?: ReactNode;
  children: ReactNode;
  role?: 'status' | 'alert' | 'note';
  className?: string;
}) {
  return (
    <div
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
      className={`flex gap-3 border bg-card px-4 py-3 text-sm text-foreground ${className}`.trim()}
    >
      <span
        aria-hidden="true"
        className="w-[3px] shrink-0 self-stretch"
        style={{ background: noticeToneHue(tone) }}
      />
      {icon ? <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span> : null}
      <div className="min-w-0 space-y-1">
        {title ? <p className="font-medium text-foreground">{title}</p> : null}
        <div className="text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}
