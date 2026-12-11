import type { UserRole } from "@/types/user";

export function canDeleteStaffAccount(
  callerRole: UserRole,
  targetRole: UserRole,
  targetArchived: boolean
): boolean {
  if (!targetArchived) return false;
  if (callerRole === "owner") return targetRole === "director";
  if (callerRole === "director") {
    return targetRole === "broker" || targetRole === "accountant" || targetRole === "marketing";
  }
  return false;
}

/**
 * The sign-in details `/api/approve-pending` returns to the approving Owner when a `staff_account`
 * request is approved (QA #4 review).
 *
 * **The Owner is the delivery path that cannot fail.** The route generates the password and, since
 * 2026-10-01, also emails it to the new staff member's personal inbox (`staffWelcomeEmail.ts`) --
 * but that email is best-effort, and a request from before forwarding existed names no inbox. The
 * Owner's dialog says whether the email went out. Without this an approved account whose email was
 * lost could never be signed in to.
 *
 * It is returned ONCE, in the approval response, and stored nowhere: not on the pending document,
 * not in the notification, not in a log. The Owner's dashboard shows it in a dialog and the Owner
 * hands it over, which is how the Owner's own New Director form already works.
 */
export type StaffCredentials = { email: string; temporaryPassword: string };

/** The credentials in an approval response, or null when it carries none (every other approval). */
export function readStaffCredentials(value: unknown): StaffCredentials | null {
  if (typeof value !== "object" || value === null) return null;
  const { email, temporaryPassword } = value as { email?: unknown; temporaryPassword?: unknown };
  if (typeof email !== "string" || !email.trim()) return null;
  if (typeof temporaryPassword !== "string" || !temporaryPassword) return null;
  return { email, temporaryPassword };
}

/** What the Owner copies to pass on: both lines, labelled, nothing else. */
export function formatStaffCredentials(credentials: StaffCredentials): string {
  return `Email: ${credentials.email}\nTemporary password: ${credentials.temporaryPassword}`;
}

/** QA #8: shown when director creation fails and the server named no reason. */
export const DIRECTOR_CREATE_FALLBACK_ERROR =
  "Could not create director account. Check access and try again.";
