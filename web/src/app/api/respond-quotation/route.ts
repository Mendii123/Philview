import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { notifyRolesServer } from "@/lib/serverNotify";
import { otherHolderOf } from "@/lib/listingHolderServer";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      idToken?: string;
      quotationId?: string;
      status?: string;
    };

    if (!body.idToken || !body.quotationId || !body.status) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    if (body.status !== "accepted" && body.status !== "declined") {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const app = getAdminApp();
    const adminAuth = getAuth(app);
    const db = getFirestore(app);

    let callerUid: string;
    try {
      callerUid = (await adminAuth.verifyIdToken(body.idToken)).uid;
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const quotationRef = db.collection("quotations").doc(body.quotationId);

    // One buyer per house (Bench, 2026-10-25): a quotation cannot be accepted on a house another
    // customer already reserved or is paying for. Ownership is re-checked in the transaction below.
    if (body.status === "accepted") {
      const pre = (await quotationRef.get()).data();
      if (pre?.customerId === callerUid && typeof pre.propertyId === "string" && pre.propertyId &&
          (await otherHolderOf(db, pre.propertyId, callerUid))) {
        return NextResponse.json({ error: "This property is no longer available. For details, contact the Philstar office." }, { status: 409 });
      }
    }

    // Not found and not-yours are deliberately indistinguishable (both 404) so a caller can't
    // enumerate other customers' quotation IDs by observing 404 vs 403.
    const claim = await db.runTransaction(async (tx) => {
      const snap = await tx.get(quotationRef);
      if (!snap.exists) return { ok: false as const, code: 404, error: "Quotation not found" };
      const data = snap.data()!;
      if (data.customerId !== callerUid) {
        return { ok: false as const, code: 404, error: "Quotation not found" };
      }
      if (data.status !== "sent") {
        return { ok: false as const, code: 409, error: "This quotation has already been responded to." };
      }
      const validUntil: Date =
        typeof data.validUntil?.toDate === "function" ? data.validUntil.toDate() : new Date(data.validUntil);
      if (validUntil.getTime() < Date.now()) {
        return { ok: false as const, code: 409, error: "This quotation has expired." };
      }
      tx.update(quotationRef, {
        status: body.status,
        respondedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { ok: true as const, quotation: data };
    });

    if (!claim.ok) {
      return NextResponse.json({ error: claim.error }, { status: claim.code });
    }
    const quotation = claim.quotation;

    const notice = {
      type: "financial",
      title: body.status === "accepted" ? "Quotation Accepted" : "Quotation Declined",
      message: `${quotation.customerName ?? "A customer"} ${body.status} the quotation for ${
        quotation.propertyName ?? "a property"
      }.`,
      relatedId: body.quotationId,
    };
    if (quotation.createdBy) {
      await db.collection("notifications").add({ ...notice, uid: quotation.createdBy, read: false, createdAt: FieldValue.serverTimestamp() });
    }
    // The Director oversees every customer decision (mock defense 2026-10-21, M1).
    await notifyRolesServer(app, db, ["director"], notice, "respond-quotation");

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[respond-quotation]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
