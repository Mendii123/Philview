/**
 * The document types a customer can request a photocopy of (Scope §13.7), split out of
 * `documentRequests.ts` (which imports the client Firebase SDK) so Philip's server-side knowledge
 * corpus can list them without booting that SDK on the server (Philip Grounded Core Plan, Phase 1).
 * `documentRequests.ts` re-exports them, so no existing import changes.
 */
export const DOCUMENT_REQUEST_TYPES = [
  "Contract to Sell",
  "Deed of Absolute Sale",
  "Statement of Account",
  "Official Receipt / Proof of Payment",
  "Certificate of Full Payment",
  "Other",
] as const;

export type DocumentRequestType = (typeof DOCUMENT_REQUEST_TYPES)[number];

/**
 * What stops a request being sent (team QA 2026-11-01): "Other" says nothing without a note (QG-22),
 * and an identical request still waiting is a repeat of the same click (QG-6).
 */
export function documentRequestProblem(
  documentType: DocumentRequestType,
  notes: string,
  existing: ReadonlyArray<{ documentType: string; notes?: string; status: string }>,
): string | null {
  const note = notes.trim();
  if (documentType === 'Other' && !note) return 'Please add a note saying which document you need.';
  const repeat = existing.some((r) => r.status === 'requested' && r.documentType === documentType && (r.notes ?? '').trim() === note);
  return repeat ? 'You already have this request waiting for our accountant.' : null;
}
