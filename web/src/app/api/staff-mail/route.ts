import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { secondFactorSatisfied } from "@/lib/staffSecondFactor";
import { CloudflareApiError, getEmailRoutingConfig } from "@/lib/cloudflareEmailRouting";
import { canManageStaffMail, isForwardableStaffAddress } from "@/lib/staffMailForward";
import {
  StaffMailInputError,
  provisionStaffMailForward,
  readStaffMailForwardStatuses,
  resendStaffMailConfirmation,
  setStaffMailForwardEnabled,
} from "@/lib/staffMailServer";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

const NOT_CONNECTED = "Mail forwarding is not connected yet. Ask the system administrator to add the Cloudflare key.";
const MAX_STATUS_UIDS = 100;

/**
 * Staff work-mail forwarding (see src/lib/staffMailForward.ts). One route, four actions, all for an
 * Owner or Director acting on a staff account they manage:
 *
 * - `status`     `{ uids }`             -> `{ statuses: { [uid]: { state, forwardTo } } }`
 * - `provision`  `{ uid, forwardTo }`   -> set up or re-point forwarding for that account's address
 * - `resend`     `{ uid }`              -> mail Cloudflare's confirmation link again
 * - `setEnabled` `{ uid, enabled }`     -> pause on archive, resume on restore
 *
 * The personal inbox is never returned unmasked. Without Cloudflare credentials `status` answers
 * `not-configured` and every change answers 503, so account creation never fails over this.
 */
export async function POST(req: Request) {
  const idToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { action?: unknown; uid?: unknown; uids?: unknown; forwardTo?: unknown; enabled?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const app = getAdminApp();
    let decoded: Awaited<ReturnType<ReturnType<typeof getAuth>["verifyIdToken"]>>;
    try {
      decoded = await getAuth(app).verifyIdToken(idToken);
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!secondFactorSatisfied(decoded)) {
      return NextResponse.json({ error: "Second factor required" }, { status: 403 });
    }

    const db = getFirestore(app);
    const caller = (await db.collection("users").doc(decoded.uid).get()).data();
    const callerRole = typeof caller?.role === "string" ? caller.role : null;
    if (caller?.archived === true || (callerRole !== "owner" && callerRole !== "director")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const limit = await checkRateLimit({ db, route: "staff-mail", identity: decoded.uid, limit: 60, windowSeconds: 60 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many requests. Try again in a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const cfg = getEmailRoutingConfig();

    if (body.action === "status") {
      const requested = Array.isArray(body.uids) ? body.uids.filter((u): u is string => typeof u === "string") : [];
      if (requested.length > MAX_STATUS_UIDS) {
        return NextResponse.json({ error: `At most ${MAX_STATUS_UIDS} accounts at a time` }, { status: 400 });
      }
      // Only accounts this caller manages, on our own domain; anything else is silently left out.
      const allowed: string[] = [];
      for (const uid of requested) {
        const target = (await db.collection("users").doc(uid).get()).data();
        if (target && canManageStaffMail(callerRole, target.role) && isForwardableStaffAddress(target.email)) allowed.push(uid);
      }
      const statuses = await readStaffMailForwardStatuses(db, cfg, allowed);
      return NextResponse.json({ statuses });
    }

    if (body.action !== "provision" && body.action !== "resend" && body.action !== "setEnabled") {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
    if (typeof body.uid !== "string" || !body.uid) {
      return NextResponse.json({ error: "Missing account" }, { status: 400 });
    }
    const target = (await db.collection("users").doc(body.uid).get()).data();
    if (!target || !canManageStaffMail(callerRole, target.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!isForwardableStaffAddress(target.email)) {
      return NextResponse.json({ error: "Only @philview.org work addresses can be forwarded." }, { status: 400 });
    }
    if (!cfg) return NextResponse.json({ error: NOT_CONNECTED }, { status: 503 });

    if (body.action === "provision") {
      if (typeof body.forwardTo !== "string") {
        return NextResponse.json({ error: "Enter their personal email." }, { status: 400 });
      }
      const status = await provisionStaffMailForward(db, cfg, { uid: body.uid, address: target.email, forwardTo: body.forwardTo });
      return NextResponse.json({ ok: true, status });
    }
    if (body.action === "resend") {
      const result = await resendStaffMailConfirmation(db, cfg, body.uid);
      return NextResponse.json({ ok: true, result });
    }
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json({ error: "Missing enabled flag" }, { status: 400 });
    }
    const changed = await setStaffMailForwardEnabled(db, cfg, body.uid, body.enabled);
    return NextResponse.json({ ok: true, changed });
  } catch (err) {
    if (err instanceof StaffMailInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof CloudflareApiError) {
      console.error("[staff-mail] Cloudflare refused", err.status, err.codes, err.message);
      return NextResponse.json({ error: `Cloudflare could not set this up: ${err.message}` }, { status: 502 });
    }
    console.error("[staff-mail] failed", err);
    return NextResponse.json({ error: "Could not update mail forwarding. Please try again." }, { status: 500 });
  }
}
