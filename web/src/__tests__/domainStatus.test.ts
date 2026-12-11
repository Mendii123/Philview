import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  STATUS_HUES,
  PAYMENT_SCHEDULE_HUES,
  NEUTRAL_HUE,
  DOMAIN_STATUS_HUES,
  domainStatusHue,
  type StatusDomain,
} from '@/lib/statusColors';

/**
 * S2 of the 2026-09-26 UI audit: every status outside property/payment was drawn as a Badge -- a
 * tinted or gold pill whose colour depended on which shadcn variant the author picked (a "New"
 * inquiry was `destructive` red on one dashboard and gold on another). Status is now ONE shape
 * (`StatusMark`, via `DomainStatus`) with a per-domain hue map, as property and payment status
 * already were.
 */
const ALLOWED = new Set<string>([...Object.values(STATUS_HUES), ...Object.values(PAYMENT_SCHEDULE_HUES), NEUTRAL_HUE]);

describe('domain status hues', () => {
  it('every hue is an existing status hue or the neutral -- no new palette', () => {
    for (const [domain, map] of Object.entries(DOMAIN_STATUS_HUES)) {
      for (const [status, hue] of Object.entries(map)) {
        expect(ALLOWED.has(hue), `${domain}.${status} = ${hue}`).toBe(true);
      }
    }
  });

  it('the same meaning gets the same hue across domains', () => {
    expect(domainStatusHue('inquiry', 'New')).toBe(STATUS_HUES.Reserved);       // someone must act
    expect(domainStatusHue('appointment', 'Pending')).toBe(STATUS_HUES.Reserved);
    expect(domainStatusHue('request', 'requested')).toBe(STATUS_HUES.Reserved);
    expect(domainStatusHue('inquiry', 'Resolved')).toBe(STATUS_HUES.Available); // done
    expect(domainStatusHue('request', 'delivered')).toBe(STATUS_HUES.Available);
    expect(domainStatusHue('approval', 'rejected')).toBe(STATUS_HUES.Sold);     // refused
    expect(domainStatusHue('interior', 'Rejected')).toBe(STATUS_HUES.Sold);
  });

  it("follows Android's per-domain colour functions where they exist (spec §5.1; final review #12)", () => {
    // util/StatusColors.kt: appointment confirmed -> success (green), completed -> info (blue).
    expect(domainStatusHue('appointment', 'Confirmed')).toBe(STATUS_HUES.Available);
    expect(domainStatusHue('appointment', 'Completed')).toBe(PAYMENT_SCHEDULE_HUES.active);
    expect(domainStatusHue('appointment', 'canceled')).toBe(STATUS_HUES.Sold);
    // quotationStatusColor: "Expired stays amber -- a quotation lapsing is not a failure".
    expect(domainStatusHue('quotation', 'expired')).toBe(STATUS_HUES.Reserved);
    expect(domainStatusHue('quotation', 'rejected')).toBe(STATUS_HUES.Sold);
    // inquiryStatusColor also reads "open" and "in-progress".
    expect(domainStatusHue('inquiry', 'open')).toBe(STATUS_HUES.Reserved);
    expect(domainStatusHue('inquiry', 'in-progress')).toBe(PAYMENT_SCHEDULE_HUES.active);
  });

  it('matching is case-insensitive (Firestore holds both "Pending" and "pending")', () => {
    expect(domainStatusHue('approval', 'Pending')).toBe(domainStatusHue('approval', 'pending'));
    expect(domainStatusHue('interior', 'approved')).toBe(domainStatusHue('interior', 'Approved'));
  });

  it('an unknown or missing status is NEUTRAL, never "resolved" (Review Focus #3)', () => {
    const domains: StatusDomain[] = ['inquiry', 'appointment', 'request', 'quotation', 'interior', 'approval', 'account', 'transaction', 'event', 'schedule', 'progress'];
    for (const d of domains) {
      expect(domainStatusHue(d, 'bogus-status')).toBe(NEUTRAL_HUE);
      expect(domainStatusHue(d, undefined)).toBe(NEUTRAL_HUE);
      expect(domainStatusHue(d, null)).toBe(NEUTRAL_HUE);
    }
  });

  it('covers every status each domain writes', () => {
    const vocab: Record<StatusDomain, string[]> = {
      inquiry: ['New', 'In Progress', 'Resolved'],
      appointment: ['Pending', 'Confirmed', 'Completed', 'Cancelled'],
      request: ['requested', 'approved', 'rejected', 'delivered'],
      quotation: ['sent', 'accepted', 'declined', 'expired'],
      interior: ['Pending', 'Approved', 'Rejected'],
      approval: ['pending', 'approved', 'rejected'],
      account: ['Active', 'Archived'],
      transaction: ['completed', 'cancelled'],
      event: ['Pending', 'Confirmed', 'Completed', 'Cancelled', 'Rescheduled', 'No-show'],
      schedule: ['active', 'overdue', 'paid', 'pending'],
      // QA #22 purchase steps: only the two that say something are coloured (below).
      progress: ['in-progress', 'done'],
    };
    for (const [d, statuses] of Object.entries(vocab) as Array<[StatusDomain, string[]]>) {
      for (const s of statuses) expect(domainStatusHue(d, s), `${d}.${s}`).not.toBe(NEUTRAL_HUE);
    }
  });

  it('a purchase step not started, or not needed, is neutral: it waits on no one and is not done', () => {
    expect(domainStatusHue('progress', 'pending')).toBe(NEUTRAL_HUE);
    expect(domainStatusHue('progress', 'not-applicable')).toBe(NEUTRAL_HUE);
    expect(domainStatusHue('progress', 'done')).toBe(domainStatusHue('interior', 'approved'));
  });
});

describe('no status is drawn as a Badge', () => {
  const ROOT = join(process.cwd(), 'src', 'components');
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const full = join(dir, f);
      return statSync(full).isDirectory() ? walk(full) : full.endsWith('.tsx') ? [full] : [];
    });
  // A Badge whose variant or children are computed from a `.status` / `archived` / overdue value.
  const STATUS_BADGE = /<Badge\b[^>]*?(status|archived|Overdue|isScheduleOverdue|isAvailable|statusLabel|badgeVariant)[\s\S]{0,160}?<\/Badge>|<Badge[^>]*>\s*\{[^}]*(\.status|statusLabel|badgeText)\b[^}]*\}\s*<\/Badge>/;

  it('control: the pattern catches a status badge', () => {
    expect(STATUS_BADGE.test("<Badge variant={inquiry.status === 'New' ? 'destructive' : 'secondary'}>{inquiry.status}</Badge>")).toBe(true);
    expect(STATUS_BADGE.test('<Badge>{appointment.status}</Badge>')).toBe(true);
    expect(STATUS_BADGE.test('<Badge variant="secondary">{propertyQuery}</Badge>')).toBe(false);
    // Final review #8 / #11: a status reached through a derived name.
    expect(STATUS_BADGE.test("<Badge variant={isAvailable ? 'default' : 'secondary'}>{statusLabel}</Badge>")).toBe(true);
    expect(STATUS_BADGE.test('<Badge variant={item.badgeVariant}>{item.badgeText}</Badge>')).toBe(true);
  });

  it('components draw status through DomainStatus / PropertyStatus / StatusMark', () => {
    const offenders = walk(ROOT)
      .filter((f) => !f.includes(join('components', 'ui')))
      // ActivityBadge is the router that sends a status AWAY from Badge: its Badge branch runs only
      // when `item.status` is unset (a role or kind label). recentActivity.test.ts pins which items
      // carry a status, so this one exemption cannot hide a status chip.
      .filter((f) => !f.endsWith('ActivityBadge.tsx'))
      .filter((f) => STATUS_BADGE.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(ROOT.length + 1).split('\\').join('/'));
    expect(offenders).toEqual([]);
  });
});
