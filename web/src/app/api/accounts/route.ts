import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { Resend } from "resend";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { secondFactorSatisfied } from "@/lib/staffSecondFactor";
import { SECOND_FACTOR_FROM, customerWelcomeEmail } from "@/lib/staffSecondFactorServer";
import { canRunAccountsAction, isAccountsAction, moneyField, normaliseCustomerEmail } from "@/lib/accountsAdmin";
import { philviewResetLink } from "@/lib/passwordResetLink";
import { personNameProblem } from "@/lib/personName";
import { notifyRolesServer } from "@/lib/serverNotify";
import type { UserRole } from "@/types/user";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

/** Where the welcome link's "continue" goes once the customer has chosen a password. */
const CONTINUE_URL = "https://philview.org/login";

const isUserNotFound = (error: unknown) => (error as { code?: unknown })?.code === "auth/user-not-found";

/**
 * Account changes that must reach Firebase Auth, not only the `users/` record (2026-10-18 scope audit).
 *
 * - `sync-archived` `{ targetUid }`: Auth `disabled` := the record's `archived`. Archiving used to
 *   change only Firestore, so only the website's own check kept an archived account out and the
 *   Android app let it straight in. A disabled account cannot sign in on any client, and its
 *   refresh tokens are revoked so an open session ends at its next token refresh.
 * - `create-customer` `{ name, email, phone, contact, balance, credits, debits, available }`: the
 *   accountant's New Customer now creates a sign-in account too (it used to `addDoc` a record no one
 *   could ever sign in to, and the customer's own later sign-up made a second, empty one). The
 *   customer chooses a password from the emailed link; the email is verified because only its owner
 *   can use that link.
 * - `update-customer-email` `{ targetUid, email }`: changes the sign-in email with the record's.
 * - `delete-customer` `{ targetUid }`: permanently deletes an ARCHIVED customer (scope 7.4): the
 *   sign-in account first, then the `users/{uid}` record with its subcollections (saved properties,
 *   chats, device tokens, layouts). The ledger (`transactions/`, `accountBalances/`,
 *   `paymentSchedules/`), appointments and inquiries are kept as the company's records.
 */
export async function POST(req: Request) {
  const idToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!isAccountsAction(body.action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const action = body.action;

  try {
    const app = getAdminApp();
    const auth = getAuth(app);
    const db = getFirestore(app);

    let decoded: Awaited<ReturnType<typeof auth.verifyIdToken>>;
    try {
      decoded = await auth.verifyIdToken(idToken);
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!secondFactorSatisfied(decoded)) {
      return NextResponse.json({ error: "Second factor required" }, { status: 403 });
    }

    const caller = (await db.collection("users").doc(decoded.uid).get()).data();
    if (!caller || caller.archived === true) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const callerRole = caller.role as UserRole | undefined;

    const limit = await checkRateLimit({ db, route: "accounts", identity: decoded.uid, limit: 20, windowSeconds: 60 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many requests. Try again in a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    if (action === "create-customer") {
      if (!canRunAccountsAction(action, callerRole)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 128) : "";
      const email = normaliseCustomerEmail(body.email);
      if (!name) return NextResponse.json({ error: "Full name is required." }, { status: 400 });
      const nameProblem = personNameProblem(name);
      if (nameProblem) return NextResponse.json({ error: nameProblem }, { status: 400 });
      if (!email) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
      const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 32) : "";
      const contact = typeof body.contact === "string" ? body.contact.trim().slice(0, 256) : "";
      const balance = moneyField(body.balance);
      const credits = moneyField(body.credits);
      const debits = moneyField(body.debits);
      const available = typeof body.available === "string" && body.available.trim() === "" ? balance + credits + debits : moneyField(body.available);

      let uid: string;
      try {
        uid = (await auth.createUser({ email, emailVerified: true, displayName: name })).uid;
      } catch (error) {
        if ((error as { code?: unknown })?.code === "auth/email-already-exists") {
          return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
        }
        throw error;
      }
      const now = new Date().toISOString();
      // The same fields the dashboard's addDoc wrote, now under the sign-in account's uid.
      await db.collection("users").doc(uid).set({
        name, email, phone, contact,
        balance, credits, debits, available,
        joinDate: now.split("T")[0],
        transactions: [],
        archived: false,
        status: "Active",
        role: "client",
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        restoredAt: null,
      });

      let welcomeMail: "sent" | "failed" | "not-configured" = "not-configured";
      const apiKey = process.env.RESEND_API_KEY;
      if (apiKey) {
        try {
          const link = philviewResetLink(await auth.generatePasswordResetLink(email, { url: CONTINUE_URL }), "Customer");
          const { error } = await new Resend(apiKey).emails.send({ from: SECOND_FACTOR_FROM, to: email, ...customerWelcomeEmail(link, name) });
          welcomeMail = error ? "failed" : "sent";
          if (error) console.error("[accounts] welcome email failed", error);
        } catch (mailErr) {
          welcomeMail = "failed";
          console.error("[accounts] welcome email failed", mailErr);
        }
      }
      await notifyRolesServer(app, db, ["director"], {
        type: "account",
        title: "New Customer",
        message: `${typeof caller.name === "string" && caller.name ? caller.name : "The accountant"} created a customer account for ${name} (${email}).`,
        relatedId: uid,
      }, "accounts");
      return NextResponse.json({ ok: true, uid, welcomeMail, available });
    }

    const targetUid = typeof body.targetUid === "string" ? body.targetUid : "";
    if (!targetUid) return NextResponse.json({ error: "Missing targetUid" }, { status: 400 });
    const targetRef = db.collection("users").doc(targetUid);
    const target = (await targetRef.get()).data();
    if (!target) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    if (!canRunAccountsAction(action, callerRole, { uid: targetUid, role: target.role as UserRole | undefined, callerUid: decoded.uid })) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (action === "sync-archived") {
      const disabled = target.archived === true;
      try {
        await auth.updateUser(targetUid, { disabled });
        if (disabled) await auth.revokeRefreshTokens(targetUid);
      } catch (error) {
        // A record with no sign-in account behind it has nothing to block.
        if (!isUserNotFound(error)) throw error;
      }
      return NextResponse.json({ ok: true, disabled });
    }

    if (action === "delete-customer") {
      if (target.archived !== true) {
        return NextResponse.json({ error: "Archive the account before deleting it permanently." }, { status: 409 });
      }
      // The record's role is not proof on its own: an accountant may create a `users` doc at any unused
      // id. The sign-in account's own role claim (set by /api/sync-claims) must not name staff.
      let authRole: unknown;
      let hasAuthUser = true;
      try {
        authRole = (await auth.getUser(targetUid)).customClaims?.role;
      } catch (error) {
        // A record with no sign-in account behind it can still be deleted; any other failure stops here.
        if (!isUserNotFound(error)) throw error;
        hasAuthUser = false;
      }
      if (authRole !== undefined && authRole !== "client") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (hasAuthUser) {
        try {
          await auth.deleteUser(targetUid);
        } catch (error) {
          if (!isUserNotFound(error)) throw error;
        }
      }
      await db.recursiveDelete(targetRef);
      return NextResponse.json({ ok: true });
    }

    // update-customer-email
    const email = normaliseCustomerEmail(body.email);
    if (!email) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    try {
      await auth.updateUser(targetUid, { email, emailVerified: true });
    } catch (error) {
      if ((error as { code?: unknown })?.code === "auth/email-already-exists") {
        return NextResponse.json({ error: "Another account already uses this email." }, { status: 409 });
      }
      if (!isUserNotFound(error)) throw error;
    }
    await targetRef.update({ email, updatedAt: new Date().toISOString() });
    return NextResponse.json({ ok: true, email });
  } catch (err) {
    console.error("[accounts]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
