import { NextResponse } from "next/server";
import { secondFactorSatisfied } from "@/lib/staffSecondFactor";
import { passwordMatches } from "@/lib/passwordCheckServer";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { canDeleteStaffAccount } from "@/lib/staffAccounts";
import type { UserRole } from "@/types/user";
import { getEmailRoutingConfig } from "@/lib/cloudflareEmailRouting";
import { removeStaffMailForward } from "@/lib/staffMailServer";
import { STAFF_PERSONAL_INBOX_COLLECTION } from "@/lib/staffInbox";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

const VALID_ROLES: UserRole[] = ["owner", "director", "broker", "accountant", "marketing", "client"];

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { idToken?: string; targetUid?: string; password?: string };
    if (!body.idToken || !body.targetUid) {
      return NextResponse.json({ error: "Missing idToken or targetUid" }, { status: 400 });
    }

    const app = getAdminApp();
    const adminAuth = getAuth(app);
    const db = getFirestore(app);

    let callerUid: string;
    let callerEmail: string | undefined;
    try {
      const decoded = await adminAuth.verifyIdToken(body.idToken);
      if (!secondFactorSatisfied(decoded)) {
        return NextResponse.json({ error: "Second factor required" }, { status: 403 });
      }
      callerUid = decoded.uid;
      callerEmail = decoded.email;
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (callerUid === body.targetUid) {
      return NextResponse.json({ error: "Cannot delete your own account" }, { status: 403 });
    }

    const callerDoc = await db.collection("users").doc(callerUid).get();
    const callerRole = callerDoc.exists ? (callerDoc.data()?.role as string | undefined) : undefined;
    if (callerRole !== "owner" && callerRole !== "director") {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    // QG-10: the password is checked here too, so the dialog is not the only thing standing in the way.
    const attempts = await checkRateLimit({ db, route: "delete-staff-account", identity: callerUid, limit: 10, windowSeconds: 60 });
    if (attempts.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many tries. Wait a minute." },
        { status: 429, headers: { "Retry-After": String(attempts.retryAfterSeconds) } }
      );
    }
    if (!(await passwordMatches(callerEmail, body.password))) {
      return NextResponse.json({ error: "Wrong password" }, { status: 403 });
    }

    const targetDoc = await db.collection("users").doc(body.targetUid).get();
    if (!targetDoc.exists) {
      return NextResponse.json({ error: "Target account not found" }, { status: 404 });
    }
    const targetData = targetDoc.data();
    const targetRole = targetData?.role as string | undefined;
    const targetArchived = targetData?.archived === true;

    if (
      !targetRole ||
      !VALID_ROLES.includes(targetRole as UserRole) ||
      !canDeleteStaffAccount(callerRole as UserRole, targetRole as UserRole, targetArchived)
    ) {
      return NextResponse.json({ error: "Not authorized to delete this account" }, { status: 403 });
    }

    // A staff record with no sign-in account behind it (made before staff accounts were created on
    // the server, 2026-10-18: "Paulo") has nothing to delete in Auth; the record itself still goes.
    await adminAuth.deleteUser(body.targetUid).catch((authErr: unknown) => {
      if ((authErr as { code?: unknown })?.code !== "auth/user-not-found") throw authErr;
    });

    try {
      await db.collection("users").doc(body.targetUid).delete();
    } catch (firestoreErr) {
      console.error(
        `[delete-staff-account] PARTIAL FAILURE: Auth user ${body.targetUid} was deleted but Firestore doc delete failed`,
        firestoreErr
      );
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }

    // The deleted account's @philview.org address stops forwarding. Best-effort: the account is
    // already gone, and a leftover rule forwards to an inbox the person owns anyway.
    const routing = getEmailRoutingConfig();
    if (routing) {
      await removeStaffMailForward(db, routing, body.targetUid).catch((mailErr: unknown) => {
        console.warn(`[delete-staff-account] mail forwarding for ${body.targetUid} not removed`, mailErr);
      });
    }
    // The saved personal inbox goes with the account (best-effort, like the forwarding).
    await db.collection(STAFF_PERSONAL_INBOX_COLLECTION).doc(body.targetUid).delete().catch(() => undefined);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[delete-staff-account]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
