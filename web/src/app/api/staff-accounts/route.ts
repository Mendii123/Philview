import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { secondFactorSatisfied } from "@/lib/staffSecondFactor";
import { isForwardableStaffAddress } from "@/lib/staffMailForward";
import { createStaffAccount, validateStaffAccountInput } from "@/lib/staffAccountServer";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

/** Which caller may create which role, by action. */
const ACTIONS = {
  "create-director": { caller: "owner", roles: ["director"] },
  // A Director's broker, accountant and marketing accounts, created directly since 2026-10-18 (Bench):
  // the thesis scope gives the Director "creation of operational staff accounts" with no Owner step.
  "create-staff": { caller: "director", roles: ["broker", "accountant", "marketing"] },
} as const;

/**
 * The Owner's New Director form (2026-10-01), and since 2026-10-18 the Director's New Staff form. Directors are the one staff role the Owner creates
 * directly, without a pending approval -- the Owner IS the approver. It used to run in the browser
 * on a second Firebase app with a password the Owner typed; it now runs here so a director gets
 * the same generated temporary password, forwarding, emailed sign-in details and must-change flag
 * as every other staff account (src/lib/staffAccountServer.ts).
 *
 * `{ action: "create-director", name, email, forwardTo }` -> `{ ok, uid, staffCredentials,
 * mailForward?, credentialsMail? }`. `staffCredentials` is the only copy of the password the Owner
 * will see, and nothing here stores or logs it.
 */
export async function POST(req: Request) {
  const idToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { action?: unknown; name?: unknown; email?: unknown; forwardTo?: unknown; role?: unknown };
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

    const action = typeof body.action === "string" && body.action in ACTIONS ? ACTIONS[body.action as keyof typeof ACTIONS] : null;
    if (!action) return NextResponse.json({ error: "Unknown action" }, { status: 400 });

    const db = getFirestore(app);
    const caller = (await db.collection("users").doc(decoded.uid).get()).data();
    if (caller?.archived === true || caller?.role !== action.caller) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const limit = await checkRateLimit({ db, route: "staff-accounts", identity: decoded.uid, limit: 10, windowSeconds: 60 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many requests. Try again in a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const role = action.roles.length === 1 ? action.roles[0] : action.roles.find((r) => r === body.role);
    if (!role) return NextResponse.json({ error: "Invalid staff role" }, { status: 400 });
    const checked = validateStaffAccountInput(body, role);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
    // New staff are always work addresses, and always forward somewhere: both forms require both.
    if (!isForwardableStaffAddress(checked.input.email)) {
      return NextResponse.json({ error: "A staff email must be an @philview.org address." }, { status: 400 });
    }
    if (!checked.input.forwardTo) {
      return NextResponse.json({ error: "Enter the personal email." }, { status: 400 });
    }

    let created;
    try {
      created = await createStaffAccount(app, db, checked.input, new Date().toISOString(), "staff-accounts");
    } catch (error) {
      if ((error as { code?: unknown })?.code === "auth/email-already-exists") {
        return NextResponse.json({ error: "That work email is already in use. Choose another." }, { status: 409 });
      }
      throw error;
    }

    // QA 2026-10-19: the Director's and Owner's bells said nothing when a staff account was made.
    // Best-effort, after the account exists: a failed notice must not turn a created account into an error.
    try {
      const leaders = await db.collection("users").where("role", "in", ["owner", "director"]).get();
      const batch = db.batch();
      const roleLabel = role.charAt(0).toUpperCase() + role.slice(1);
      leaders.docs.forEach((leader) => {
        if (leader.data().archived === true) return;
        batch.set(db.collection("notifications").doc(), {
          uid: leader.id,
          type: "account",
          title: "New Staff Account",
          message: `${typeof caller.name === "string" && caller.name ? caller.name : "A manager"} created a ${roleLabel} account for ${checked.input.name} (${checked.input.email}).`,
          relatedId: created.uid,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (noticeErr) {
      console.warn("[staff-accounts] new-account notices not written", noticeErr);
    }

    return NextResponse.json({
      ok: true,
      uid: created.uid,
      staffCredentials: created.staffCredentials,
      ...(created.mailForward ? { mailForward: created.mailForward } : {}),
      ...(created.credentialsMail ? { credentialsMail: created.credentialsMail } : {}),
    });
  } catch (err) {
    console.error("[staff-accounts]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
