import { describe, it, expect } from 'vitest';
import {
  PASSWORD_MISSING_CLASSES,
  PASSWORD_RULES,
  PASSWORD_TOO_SHORT,
  validatePassword,
  validatePasswordStrength,
} from '@/lib/passwordPolicy';

/**
 * `passwordPolicy.ts` governs ACCOUNT CREATION -- `AuthPage` signup, and the director/staff
 * creation forms in `CompanyOwnerDashboard` and `DirectorDashboard`. Until now it was untested,
 * while Android carried 12 tests for its own password rules. That was backwards: the mirror was
 * pinned and the authority was not.
 *
 * Since 2026-08-20 it governs EVERY flow that sets a password, on both platforms. The
 * change-password flow used to carry its own laxer inline copy without a symbol, and Android's
 * signup enforced nothing at all; `ProfileSettingsPage` now calls `validatePasswordStrength`
 * below, and Android's `PasswordPolicy.kt` mirrors it message-for-message.
 */

const VALID = 'Abcdefg1!';

describe('PASSWORD_RULES', () => {
  it('has exactly five rules', () => {
    expect(PASSWORD_RULES).toHaveLength(5);
  });

  // The order is pinned because `PasswordRequirements.tsx` renders this array directly, so the
  // list the user reads is this order. Reordering silently reorders the UI.
  it('keeps its rules in the order the UI renders them', () => {
    expect(PASSWORD_RULES.map((r) => r.id)).toEqual(['length', 'upper', 'lower', 'number', 'symbol']);
  });

  // Pinned because these strings are user-facing: they are the checklist shown live under the
  // password field during signup. Changing one is a copy change, not a refactor.
  it('keeps the labels the user actually reads', () => {
    expect(PASSWORD_RULES.map((r) => r.label)).toEqual([
      'At least 8 characters',
      'One uppercase letter',
      'One lowercase letter',
      'One number',
      'One symbol (e.g. ! @ # $ %)',
    ]);
  });
});

describe('individual rules', () => {
  const rule = (id: string) => {
    const found = PASSWORD_RULES.find((r) => r.id === id);
    if (!found) throw new Error(`no rule with id "${id}"`);
    return found;
  };

  it('length accepts exactly 8 characters', () => {
    expect(rule('length').test('Abcdefg1')).toBe(true);
  });

  it('length rejects 7 characters', () => {
    expect(rule('length').test('Abcdef1')).toBe(false);
  });

  it('upper requires an uppercase letter', () => {
    expect(rule('upper').test('abcdefg1!')).toBe(false);
    expect(rule('upper').test('Abcdefg1!')).toBe(true);
  });

  it('lower requires a lowercase letter', () => {
    expect(rule('lower').test('ABCDEFG1!')).toBe(false);
    expect(rule('lower').test('ABCDEFg1!')).toBe(true);
  });

  it('number requires a digit', () => {
    expect(rule('number').test('Abcdefgh!')).toBe(false);
    expect(rule('number').test('Abcdefg1!')).toBe(true);
  });

  it('symbol accepts any non-alphanumeric, not just the ones named in the label', () => {
    expect(rule('symbol').test('Abcdefg1')).toBe(false);
    for (const p of ['Abcdefg1!', 'Abcdefg1_', 'Abcdefg1-', 'Abcdefg1 ', 'Abcdefg1é']) {
      expect(rule('symbol').test(p)).toBe(true);
    }
  });
});

describe('validatePassword', () => {
  it('accepts a password satisfying every rule', () => {
    expect(validatePassword(VALID)).toBe(true);
  });

  it('rejects an empty password', () => {
    expect(validatePassword('')).toBe(false);
  });

  // One test per rule, each failing ONLY that rule, so a failure names the regression precisely
  // rather than just reporting "invalid".
  it.each([
    ['too short', 'Abc1!'],
    ['no uppercase', 'abcdefg1!'],
    ['no lowercase', 'ABCDEFG1!'],
    ['no number', 'Abcdefgh!'],
    ['no symbol', 'Abcdefg1'],
  ])('rejects a password with %s', (_label, password) => {
    expect(validatePassword(password)).toBe(false);
  });

  it('requires ALL rules, not merely most of them', () => {
    // Four of five satisfied is still a rejection -- guards against someone switching
    // `.every` to `.some` or a threshold count.
    expect(validatePassword('Abcdefg1')).toBe(false);
  });
});

/**
 * These replace the old TRIPWIRE block, which pinned a divergence that no longer exists.
 *
 * That block recorded two policies split by flow -- account creation demanding a symbol while
 * password change did not -- and existed so the split could not be closed by accident. It was
 * closed deliberately on 2026-08-20 (Gap Register D2), so the block went with it, in the same
 * commit as the reconciliation exactly as it instructed.
 *
 * What replaces it pins the OPPOSITE property: that one rule now serves every flow. The message
 * strings below are duplicated verbatim in Android's `PasswordPolicy.kt`. There is no build-time
 * link between the two -- these assertions are the link. If you change a message here, change it
 * there in the same pass, or the two platforms start giving different reasons for the same refusal.
 */
describe('validatePasswordStrength', () => {
  it('accepts a password meeting every rule', () => {
    expect(validatePasswordStrength(VALID)).toBeNull();
  });

  it('reports length before the character rules', () => {
    // Fails both. Length is the more actionable message, so it must win -- and Android orders
    // its checks the same way.
    expect(validatePasswordStrength('Ab1')).toBe(PASSWORD_TOO_SHORT);
  });

  it('rejects a password with no symbol', () => {
    // The whole point of D2's reconciliation: this used to be accepted by password change.
    expect(validatePasswordStrength('Abcdefg1')).toBe(PASSWORD_MISSING_CLASSES);
  });

  it('rejects a password with no number', () => {
    expect(validatePasswordStrength('Abcdefgh!')).toBe(PASSWORD_MISSING_CLASSES);
  });

  it('accepts a space as a symbol', () => {
    // Matches Android's `!it.isLetterOrDigit()`. Pinned on both sides so neither narrows to a
    // fixed punctuation list and starts rejecting passwords the other accepts.
    expect(validatePasswordStrength('Abcdefg 1')).toBeNull();
  });

  it('accepts a non-ascii symbol', () => {
    expect(validatePasswordStrength('Abcdefg1£')).toBeNull();
  });

  it('derives from PASSWORD_RULES rather than restating them', () => {
    // Guards the actual failure mode this reconciliation was meant to end: a second hand-written
    // copy of the rules drifting from the checklist the user is shown. Adding a rule to
    // PASSWORD_RULES must automatically tighten this function.
    const failsEveryRuleButLength = 'aaaaaaaa';
    expect(validatePassword(failsEveryRuleButLength)).toBe(false);
    expect(validatePasswordStrength(failsEveryRuleButLength)).toBe(PASSWORD_MISSING_CLASSES);
  });
});

describe('message strings shared with Android', () => {
  it('keeps the exact wording PasswordPolicy.kt also hard-codes', () => {
    expect(PASSWORD_TOO_SHORT).toBe('Password must be at least 8 characters.');
    expect(PASSWORD_MISSING_CLASSES).toBe(
      'Password must include uppercase, lowercase, a number, and a symbol.',
    );
  });
});
