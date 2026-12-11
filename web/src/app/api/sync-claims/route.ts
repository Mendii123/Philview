import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { buildRoleClaims, secondFactorSatisfied } from "@/lib/staffSecondFactor";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

const STAFF_AND_CLIENT_ROLES = ["owner", "director", "accountant", "broker", "marketing", "client"];

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { idToken?: string; targetUid?: string };
    if (!body.idToken) {
      return NextResponse.json({ error: "Missing idToken" }, { status: 400 });
    }

    const app = getAdminApp();
    const adminAuth = getAuth(app);
    const db = getFirestore(app);

    let callerUid: string;
    let callerSecondFactorOk: boolean;
    try {
      const decoded = await adminAuth.verifyIdToken(body.idToken);
      callerUid = decoded.uid;
      callerSecondFactorOk = secondFactorSatisfied(decoded);
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const targetUid = body.targetUid?.trim() || callerUid;

    if (targetUid !== callerUid) {
      // Syncing your OWN claims must work before the emailed code (it is how the requirement is set);
      // acting on someone else's account is a staff action and needs this sign-in's code.
      if (!callerSecondFactorOk) {
        return NextResponse.json({ error: "Second factor required" }, { status: 403 });
      }
      const callerDoc = await db.collection("users").doc(callerUid).get();
      const callerRole = callerDoc.exists ? (callerDoc.data()?.role as string | undefined) : undefined;
      if (callerRole !== "owner" && callerRole !== "director") {
        return NextResponse.json({ error: "Not authorized to sync this account" }, { status: 403 });
      }
    }

    const targetDoc = await db.collection("users").doc(targetUid).get();
    if (!targetDoc.exists) {
      return NextResponse.json({ error: "User profile not found" }, { status: 404 });
    }

    const rawRole = targetDoc.data()?.role;
    const role = STAFF_AND_CLIENT_ROLES.includes(rawRole) ? rawRole : "client";

    // Merged, never replaced: `{ role }` alone would erase a completed sign-in code (sf_auth_time).
    const targetUser = await adminAuth.getUser(targetUid);
    await adminAuth.setCustomUserClaims(
      targetUid,
      buildRoleClaims(targetUser.customClaims ?? {}, role, targetUser.email ?? targetDoc.data()?.email),
    );

    // QG-19: a verified customer takes over the Contact Us inquiries sent from their address, so the
    // conversation continues on the site. Unverified, the address proves nothing. Best-effort.
    if (role === "client" && targetUser.emailVerified && targetUser.email) {
      try {
        const unclaimed = await db.collection("inquiries").where("clientEmail", "==", targetUser.email).get();
        await Promise.all(unclaimed.docs.filter((d) => !d.data().userId).map((d) => d.ref.update({ userId: targetUid })));
      } catch (err) {
        console.warn("[sync-claims] inquiries not claimed", err);
      }
    }

    return NextResponse.json({ ok: true, role });
  } catch (err) {
    console.error("[sync-claims]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
