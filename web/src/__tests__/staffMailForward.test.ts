import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  STAFF_MAIL_FORWARD_COLLECTION,
  canManageStaffMail,
  describeMailForward,
  isForwardableStaffAddress,
  mailForwardRuleName,
  mailForwardState,
  validateForwardTo,
} from '@/lib/staffMailForward';

describe('validateForwardTo', () => {
  it('accepts a personal inbox and normalises it', () => {
    expect(validateForwardTo('  Maria.Santos@Gmail.com ')).toEqual({ ok: true, email: 'maria.santos@gmail.com' });
  });

  it('refuses empty, malformed and over-long input', () => {
    expect(validateForwardTo('').ok).toBe(false);
    expect(validateForwardTo('maria').ok).toBe(false);
    expect(validateForwardTo('maria@gmail').ok).toBe(false);
    expect(validateForwardTo(`${'a'.repeat(120)}@gmail.com`).ok).toBe(false);
  });

  it('refuses our own domain (a forwarding loop) and demo .local addresses', () => {
    expect(validateForwardTo('maria@philview.org').ok).toBe(false);
    expect(validateForwardTo('demo+owner@philview.local').ok).toBe(false);
  });
});

describe('isForwardableStaffAddress', () => {
  it('is true only for a named @philview.org address', () => {
    expect(isForwardableStaffAddress('maria@philview.org')).toBe(true);
    expect(isForwardableStaffAddress('MARIA@PHILVIEW.ORG')).toBe(true);
    expect(isForwardableStaffAddress('@philview.org')).toBe(false);
    expect(isForwardableStaffAddress('philview_director@gmail.com')).toBe(false);
    expect(isForwardableStaffAddress('demo+director@philview.local')).toBe(false);
    expect(isForwardableStaffAddress(undefined)).toBe(false);
  });
});

describe('canManageStaffMail', () => {
  it('lets the Owner manage every staff role', () => {
    for (const role of ['director', 'broker', 'accountant', 'marketing']) expect(canManageStaffMail('owner', role)).toBe(true);
  });

  it('lets a Director manage its own staff but not another director', () => {
    expect(canManageStaffMail('director', 'broker')).toBe(true);
    expect(canManageStaffMail('director', 'accountant')).toBe(true);
    expect(canManageStaffMail('director', 'marketing')).toBe(true);
    expect(canManageStaffMail('director', 'director')).toBe(false);
  });

  it('never reaches customers or the owner, and gives other roles nothing', () => {
    expect(canManageStaffMail('owner', 'client')).toBe(false);
    expect(canManageStaffMail('owner', 'owner')).toBe(false);
    expect(canManageStaffMail('accountant', 'broker')).toBe(false);
    expect(canManageStaffMail(null, 'broker')).toBe(false);
  });
});

describe('mailForwardState', () => {
  const base = { configured: true, hasRecord: true, enabled: true, destinationVerified: true };
  it('maps each fact to one state, configuration first', () => {
    expect(mailForwardState(base)).toBe('active');
    expect(mailForwardState({ ...base, destinationVerified: false })).toBe('awaiting-confirmation');
    expect(mailForwardState({ ...base, enabled: false })).toBe('paused');
    expect(mailForwardState({ ...base, hasRecord: false })).toBe('not-set-up');
    expect(mailForwardState({ ...base, configured: false })).toBe('not-configured');
  });

  it('describes each state in plain words and names the masked inbox when known', () => {
    expect(describeMailForward('active', 'm***a@gmail.com')).toBe('Mail forwards to m***a@gmail.com');
    expect(describeMailForward('awaiting-confirmation', 'm***a@gmail.com')).toContain('confirm');
    expect(describeMailForward('not-configured')).toContain('not connected');
    expect(mailForwardRuleName('maria@philview.org')).toBe('Philview staff: maria@philview.org');
  });
});

describe('staffMailForwards is Admin-only', () => {
  it('has no firestore.rules block, so the deny-all catch-all covers it', () => {
    const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');
    expect(STAFF_MAIL_FORWARD_COLLECTION).toBe('staffMailForwards');
    expect(rules).not.toMatch(/match \/staffMailForwards/);
    // Control: the catch-all the collection falls to is still there.
    expect(rules).toMatch(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  });
});
