import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { canReassign, currentTeam, TEAM_LABELS } from "@/lib/reassign";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { notifyRolesServer } from "@/lib/serverNotify";
import { secondFactorSatisfied } from "@/lib/staffSecondFactor";

const COLLECTIONS = { inquiry: "inquiries", appointment: "appointments" } as const;

/**
 * Team QA 2026-11-01 (QG-7): a team passes an inquiry or appointment to another. On the server so
 * the new team is told, and so `firestore.rules`' staff lists need not open `department`, which
 * would let any staff member move any record without this check.
 */
export async function POST(req: Request) {
  try {
    const app = getApps()[0] ?? initializeApp();
    const idToken = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const decoded = await getAuth(app).verifyIdToken(idToken, true).catch(() => null);
    if (!decoded) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!secondFactorSatisfied(decoded)) return NextResponse.json({ error: "Second factor required" }, { status: 403 });

    const db = getFirestore(app);
    const limit = await checkRateLimit({ db, route: "reassign", identity: decoded.uid, limit: 30, windowSeconds: 60 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many requests. Try again in a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }

    const body = (await req.json().catch(() => ({}))) as { kind?: string; id?: string; team?: string };
    const collection = COLLECTIONS[body.kind as keyof typeof COLLECTIONS];
    if (!collection || !body.id) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const caller = (await db.doc(`users/${decoded.uid}`).get()).data();
    if (!caller || caller.archived === true) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

    const ref = db.collection(collection).doc(body.id);
    const record = await ref.get();
    if (!record.exists) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const from = currentTeam(record.data() ?? {});
    const to = body.team;
    if (!canReassign(caller.role, from, to)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

    await ref.update({
      department: to,
      transferredFrom: from,
      transferredBy: decoded.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const noun = body.kind === "inquiry" ? "inquiry" : "appointment";
    await notifyRolesServer(
      app,
      db,
      [to],
      {
        type: noun,
        title: `Transferred ${noun}`,
        message: `${TEAM_LABELS[from]} passed ${record.data()?.clientName || "a customer"}'s ${noun} to your team.`,
        relatedId: body.id,
      },
      "reassign",
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("reassign failed", error);
    return NextResponse.json({ error: "Could not transfer it." }, { status: 500 });
  }
}
