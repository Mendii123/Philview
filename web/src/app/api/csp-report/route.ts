import { NextRequest } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import { checkRateLimit, getClientIp, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import {
  CSP_REPORT_MAX_BYTES,
  extractCspReportEntries,
  formatCspViolation,
  summariseCspViolations,
} from "@/lib/cspReport";

/**
 * Collector for CSP violation reports (Q38).
 *
 * Built for the Report-Only phase, to learn what a real policy would break *before* enforcing it.
 * Since 2026-09-30 the policy is ENFORCED, so each report here is something a visitor's browser
 * actually BLOCKED -- a new third-party origin nobody added to `src/lib/csp.ts` shows up here first.
 * Without it those would surface only in each user's devtools console, where nobody would see them.
 *
 * Deliberately unauthenticated: browsers send violation reports as a background POST with **no
 * credentials**, so requiring auth would collect nothing. It is rate limited instead.
 *
 * This only ever logs. It does not write to Firestore and must not start to — a page pulling in a
 * blocked resource can emit a report per occurrence per page view, so persisting them is an
 * unbounded write vector on an endpoint anyone can post to.
 */

// Defined locally to match every other route needing admin (chat, approve-pending, image-search,
// glb-proxy). Not refactored into a shared helper here; that is a separate change.
function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

// Generous: a single page load can legitimately emit several distinct violations while the policy is
// still being tuned, and throttling too hard would hide exactly the signal this endpoint exists for.
const RATE_LIMIT_PER_MINUTE = 60;

export async function POST(request: NextRequest) {
  const identity = `ip:${getClientIp(request.headers)}`;
  const rateLimit = await checkRateLimit({
    db: getAdminFirestore(getAdminApp()),
    route: "csp-report",
    identity,
    limit: RATE_LIMIT_PER_MINUTE,
    windowSeconds: 60,
  });
  if (rateLimit.limited && RATE_LIMIT_ENFORCE) {
    // 429 rather than a silent drop so the behaviour is observable, though browsers ignore the body.
    return new Response(null, {
      status: 429,
      headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
    });
  }

  // A report is NOT small: Chrome batches a page's violations into one POST. See CSP_REPORT_MAX_BYTES
  // for the 413s that hid the loudest pages until 2026-09-23.
  const raw = await request.text();
  if (raw.length > CSP_REPORT_MAX_BYTES) {
    return new Response(null, { status: 413 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Malformed reports are not worth a 400 -- nothing reads the status, and returning an error
    // would only add noise. Acknowledge and drop.
    return new Response(null, { status: 204 });
  }

  // One line per DISTINCT violation with a count, prefixed so it can be grepped out of the platform
  // logs. Deliberately not logging the whole report: `script-sample` can contain page content, and a
  // query string can contain what a visitor typed.
  for (const summary of summariseCspViolations(extractCspReportEntries(parsed))) {
    console.warn(formatCspViolation(summary));
  }

  // 204 is the conventional answer; browsers neither read nor retry on the body.
  return new Response(null, { status: 204 });
}
