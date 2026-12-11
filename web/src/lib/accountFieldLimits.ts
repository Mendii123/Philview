/**
 * QA #7: the one length cap on an account's free-text NAME and EMAIL fields, web and server.
 *
 * Before this the limits disagreed: 80 on the profile's name field, 100 on `/api/approve-pending`'s
 * staff name, and none anywhere else -- so a Director could type a 101-character name that the
 * form accepted and the approval then refused with a 400.
 *
 * Used as `maxLength` on every account-creation and profile name/email input (Owner's new
 * director, Director's staff request, Accountant's new client, AuthPage sign-up, Profile &
 * Settings) and by the approve-pending `staff_account` check, so the form and the route agree.
 * **Passwords are deliberately NOT capped:** a `maxLength` there silently truncates a pasted
 * password at sign-up, and the uncapped sign-in field would then never match it. The M.I. field
 * takes one letter, upper case ([middleInitialInput]).
 *
 * **MIRRORED ON ANDROID** with the same literal 128 (sign-up and profile edit write the same
 * `users/{uid}.name`). No build-time link -- `accountFieldLimits.test.ts` pins the literal here and
 * a Kotlin test pins it there, the `passwordPolicy.ts` arrangement. Change one, change both in the
 * same pass.
 *
 * A UI `maxLength` is a courtesy, not a control: anyone with an ID token can write `users/{uid}`
 * directly. The server check above is the enforcing half for staff accounts.
 */
export const ACCOUNT_TEXT_MAX_LENGTH = 128;

/**
 * The sign-up Middle Initial as typed: letters only, one, upper case ("d." -> "D"). Team QA
 * 2026-10-27 saw a lower-case "a" in the field. Mirrors Android's `capMiddleInitial()`
 * (`util/AccountFieldLimits.kt`); the tests on each side are the link.
 */
export function middleInitialInput(proposed: string): string {
  return proposed.replace(/[^\p{L}]/gu, '').slice(0, 1).toUpperCase();
}
