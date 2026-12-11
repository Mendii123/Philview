import type { Firestore } from 'firebase-admin/firestore';
import {
  type EmailRoutingConfig,
  createForwardRule,
  deleteDestinationAddress,
  deleteForwardRule,
  ensureDestinationAddress,
  listDestinationAddresses,
  listForwardRules,
  updateForwardRule,
} from './cloudflareEmailRouting';
import { maskEmail } from './staffSecondFactor';
import {
  type MailForwardState,
  STAFF_MAIL_FORWARD_COLLECTION,
  isForwardableStaffAddress,
  mailForwardRuleName,
  mailForwardState,
  validateForwardTo,
} from './staffMailForward';

/**
 * Server half of staff mail forwarding (see `src/lib/staffMailForward.ts`). Each staff uid has at
 * most one `staffMailForwards/{uid}` record naming its Cloudflare rule and destination; the
 * personal inbox is stored only there (Admin SDK only, no rules block) and is shown masked.
 */

export interface StaffMailForwardRecord {
  address: string;
  forwardTo: string;
  /** Null until the first rule exists: Cloudflare will not create one before the inbox is confirmed. */
  ruleId: string | null;
  destinationId: string;
  enabled: boolean;
  /** The rule is not (yet) forwarding to `forwardTo`: waiting for the person to confirm the inbox. */
  pending?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMailForwardStatus {
  state: MailForwardState;
  /** Masked personal inbox, e.g. "m***a@gmail.com". Never the full address. */
  forwardTo: string | null;
}

export class StaffMailInputError extends Error {}

function recordRef(db: Firestore, uid: string) {
  return db.collection(STAFF_MAIL_FORWARD_COLLECTION).doc(uid);
}

async function readRecord(db: Firestore, uid: string): Promise<StaffMailForwardRecord | null> {
  const snap = await recordRef(db, uid).get();
  return snap.exists ? (snap.data() as StaffMailForwardRecord) : null;
}

/**
 * Creates (or re-points) the forwarding rule for one staff address. Cloudflare emails the personal
 * inbox a confirmation link if it has not been confirmed before; until then the state is
 * `awaiting-confirmation`.
 */
export async function provisionStaffMailForward(
  db: Firestore,
  cfg: EmailRoutingConfig,
  input: { uid: string; address: string; forwardTo: string; now?: string }
): Promise<StaffMailForwardStatus> {
  if (!isForwardableStaffAddress(input.address)) {
    throw new StaffMailInputError('Only @philview.org addresses can be forwarded.');
  }
  const forwardTo = validateForwardTo(input.forwardTo);
  if (!forwardTo.ok) throw new StaffMailInputError(forwardTo.error);

  const address = input.address.trim().toLowerCase();
  const now = input.now ?? new Date().toISOString();
  const destination = await ensureDestinationAddress(cfg, forwardTo.email);
  const rule = { address, forwardTo: forwardTo.email, name: mailForwardRuleName(address), enabled: true };

  const existing = await readRecord(db, input.uid);
  // Cloudflare refuses a rule to an inbox nobody has confirmed yet ("Destination address is not
  // verified" -- every staff account made on 2026-10-21 except the one whose Gmail was already
  // confirmed). So an unconfirmed forward is recorded as pending, and activatePendingForwards() adds
  // its rule once the person clicks Cloudflare's link, instead of the forward being lost.
  const pending = !destination.verified;
  let ruleId: string | null;
  if (!pending) {
    ruleId = await upsertForwardRule(db, cfg, rule, existing?.ruleId ?? null);
  } else {
    ruleId = existing?.ruleId ?? null;
    // A re-point to an unconfirmed inbox must not keep forwarding to the OLD inbox meanwhile: the
    // rule is switched off (it still names the old, confirmed inbox, which Cloudflare accepts),
    // and deleted if even that is refused. Activation switches it back on at the new inbox.
    if (existing?.ruleId && existing.forwardTo !== forwardTo.email) {
      const off = { address: existing.address, forwardTo: existing.forwardTo, name: mailForwardRuleName(existing.address), enabled: false };
      await updateForwardRule(cfg, existing.ruleId, off).catch(async () => {
        await deleteForwardRule(cfg, existing.ruleId as string);
        ruleId = null;
      });
    }
  }

  const record: StaffMailForwardRecord = {
    address,
    forwardTo: forwardTo.email,
    ruleId,
    destinationId: destination.id,
    enabled: true,
    pending,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await recordRef(db, input.uid).set(record);
  // A re-point can leave the old inbox unused; tidy it, never failing the call over it.
  if (existing && existing.forwardTo !== forwardTo.email) {
    await removeDestinationIfUnused(db, cfg, existing.destinationId, existing.forwardTo).catch(() => undefined);
  }
  return {
    state: mailForwardState({ configured: true, hasRecord: true, enabled: true, destinationVerified: !!destination.verified }),
    forwardTo: maskEmail(forwardTo.email),
  };
}

async function ruleInUse(db: Firestore, ruleId: string): Promise<boolean> {
  return !(await db.collection(STAFF_MAIL_FORWARD_COLLECTION).where('ruleId', '==', ruleId).limit(1).get()).empty;
}

/** Updates the known rule, else reuses a rule already matching the address (left by a deleted account), else creates one. */
async function upsertForwardRule(
  db: Firestore,
  cfg: EmailRoutingConfig,
  rule: { address: string; forwardTo: string; name: string; enabled: boolean },
  knownRuleId: string | null
): Promise<string> {
  if (knownRuleId) {
    await updateForwardRule(cfg, knownRuleId, rule);
    return knownRuleId;
  }
  // Only a rule this app made (its own name) that no current record uses: never take over a rule
  // someone set up by hand in Cloudflare, or one another staff record still points at.
  const orphan = (await listForwardRules(cfg)).find((r) => r.address === rule.address && r.name === rule.name);
  if (orphan?.id && !(await ruleInUse(db, orphan.id))) {
    await updateForwardRule(cfg, orphan.id, rule);
    return orphan.id;
  }
  return createForwardRule(cfg, rule);
}

async function activateIfConfirmed(
  db: Firestore,
  cfg: EmailRoutingConfig,
  uid: string,
  record: StaffMailForwardRecord,
  verified: Set<string>
): Promise<boolean> {
  if (!record.pending || !record.enabled || !verified.has(record.forwardTo)) return false;
  const ruleId = await upsertForwardRule(
    db,
    cfg,
    { address: record.address, forwardTo: record.forwardTo, name: mailForwardRuleName(record.address), enabled: true },
    record.ruleId
  );
  // The account may have been archived, deleted or re-pointed while Cloudflare was answering. Re-read:
  // if anything changed, the rule just switched on is taken down again and the record stays pending
  // (a later run activates whatever is current). A failed take-down is NOT swallowed: the rule id is
  // kept on the record and the error thrown, so the caller logs it and the next run retries.
  const now = await readRecord(db, uid);
  const unchanged = !!now && now.enabled && !!now.pending && now.forwardTo === record.forwardTo && now.address === record.address;
  if (!unchanged) {
    try {
      await deleteForwardRule(cfg, ruleId);
      if (now) await recordRef(db, uid).update({ ruleId: null, updatedAt: new Date().toISOString() });
    } catch (err) {
      if (now) await recordRef(db, uid).update({ ruleId, updatedAt: new Date().toISOString() });
      throw err;
    }
    return false;
  }
  await recordRef(db, uid).update({ ruleId, pending: false, updatedAt: new Date().toISOString() });
  record.ruleId = ruleId;
  record.pending = false;
  return true;
}

/**
 * Turns on every pending forward whose inbox has been confirmed since. Runs on each staff sign-in
 * (for that uid), on every account-list read, and on the reminders cron (all pending), so a forward
 * starts working soon after the person clicks Cloudflare's link, whoever created the account.
 */
export async function activatePendingForwards(db: Firestore, cfg: EmailRoutingConfig, uids?: string[]): Promise<number> {
  const records: Array<readonly [string, StaffMailForwardRecord | null]> = uids
    ? await Promise.all(uids.map(async (uid) => [uid, await readRecord(db, uid)] as const))
    : (await db.collection(STAFF_MAIL_FORWARD_COLLECTION).where('pending', '==', true).get()).docs.map(
        (d) => [d.id, d.data() as StaffMailForwardRecord] as const
      );
  const waiting = records.filter(([, r]) => r?.pending && r.enabled);
  if (waiting.length === 0) return 0;
  const verified = new Set((await listDestinationAddresses(cfg)).filter((d) => d.verified).map((d) => d.email));
  let activated = 0;
  for (const [uid, record] of waiting) {
    if (record && (await activateIfConfirmed(db, cfg, uid, record, verified))) activated += 1;
  }
  return activated;
}

/** One Cloudflare listing for any number of uids, so an account list costs one API call. */
export async function readStaffMailForwardStatuses(
  db: Firestore,
  cfg: EmailRoutingConfig | null,
  uids: string[]
): Promise<Record<string, StaffMailForwardStatus>> {
  const out: Record<string, StaffMailForwardStatus> = {};
  if (!cfg) {
    for (const uid of uids) out[uid] = { state: 'not-configured', forwardTo: null };
    return out;
  }
  const records = await Promise.all(uids.map(async (uid) => [uid, await readRecord(db, uid)] as const));
  const verified = new Set(
    records.some(([, r]) => r)
      ? (await listDestinationAddresses(cfg)).filter((d) => d.verified).map((d) => d.email)
      : []
  );
  for (const [uid, record] of records) {
    if (record) await activateIfConfirmed(db, cfg, uid, record, verified).catch(() => false);
    out[uid] = {
      state: mailForwardState({
        configured: true,
        hasRecord: !!record,
        enabled: record?.enabled ?? false,
        destinationVerified: !!record && !record.pending && verified.has(record.forwardTo),
      }),
      forwardTo: record ? maskEmail(record.forwardTo) : null,
    };
  }
  return out;
}

/** Archive pauses forwarding (an ex-staff member should not keep receiving work mail); restore resumes it. */
export async function setStaffMailForwardEnabled(
  db: Firestore,
  cfg: EmailRoutingConfig,
  uid: string,
  enabled: boolean,
  now = new Date().toISOString()
): Promise<boolean> {
  const record = await readRecord(db, uid);
  if (!record) return false;
  // A live rule is always set to the wanted state, even when the record already says so (the two
  // could have drifted); a pending forward has no live rule, and activation only runs when enabled.
  if (record.enabled === enabled && !(record.ruleId && !record.pending)) return true;
  if (record.ruleId && !record.pending) await updateForwardRule(cfg, record.ruleId, {
    address: record.address,
    forwardTo: record.forwardTo,
    name: mailForwardRuleName(record.address),
    enabled,
  });
  await recordRef(db, uid).update({ enabled, updatedAt: now });
  return true;
}

/**
 * Sends Cloudflare's confirmation email again. Cloudflare has no "resend" call, so an unconfirmed
 * destination is deleted and created again, which mails a fresh link; a confirmed one is left alone.
 */
export async function resendStaffMailConfirmation(
  db: Firestore,
  cfg: EmailRoutingConfig,
  uid: string,
  now = new Date().toISOString()
): Promise<'sent' | 'already-confirmed' | 'not-set-up'> {
  const record = await readRecord(db, uid);
  if (!record) return 'not-set-up';
  const current = (await listDestinationAddresses(cfg)).find((d) => d.email === record.forwardTo);
  if (current?.verified) return 'already-confirmed';
  if (current) await deleteDestinationAddress(cfg, current.id);
  const fresh = await ensureDestinationAddress(cfg, record.forwardTo);
  await recordRef(db, uid).update({ destinationId: fresh.id, updatedAt: now });
  return 'sent';
}

/** Permanent staff deletion: the rule goes; the inbox goes too unless another staff address uses it. */
export async function removeStaffMailForward(db: Firestore, cfg: EmailRoutingConfig, uid: string): Promise<boolean> {
  const record = await readRecord(db, uid);
  if (!record) return false;
  if (record.ruleId) await deleteForwardRule(cfg, record.ruleId);
  await recordRef(db, uid).delete();
  await removeDestinationIfUnused(db, cfg, record.destinationId, record.forwardTo).catch(() => undefined);
  return true;
}

async function removeDestinationIfUnused(db: Firestore, cfg: EmailRoutingConfig, destinationId: string, forwardTo: string) {
  const stillUsed = await db.collection(STAFF_MAIL_FORWARD_COLLECTION).where('forwardTo', '==', forwardTo).limit(1).get();
  if (stillUsed.empty && destinationId) await deleteDestinationAddress(cfg, destinationId);
}
