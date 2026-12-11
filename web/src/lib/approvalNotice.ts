import { ACCOUNT_TEXT_MAX_LENGTH } from './accountFieldLimits';
import { formatCurrency } from './currency';

/**
 * The text of the notification `/api/approve-pending` sends the submitter of an SOD item (QA #14).
 *
 * It used to read `Your property listing request was approved by X.` and nothing else -- no
 * property, no amount, no person -- so five different approvals were five identical rows and read
 * as one approval delivered five times. Each message now names its item.
 *
 * **Built only from the pending document's own `data`**, which the route has already read and
 * claimed -- never from the request body, which the approver controls. Pure, so the node-env suite
 * pins the wording without the emulator.
 *
 * **That `data` is free text typed by the SUBMITTER, and the rules do not validate it.** The notice
 * is written on the Admin SDK, past every rule, so each field is cut to `NOTICE_FIELD_MAX_LENGTH`
 * and flattened to one line before it is interpolated: a pending document cannot produce an
 * oversized notification or one whose line breaks imitate a second message. `firestore.rules`
 * separately binds `submittedBy` to the submitter, so the notice can only land in their own inbox.
 */

/** The longest any one interpolated field may be: the cap the account forms already use (128). */
export const NOTICE_FIELD_MAX_LENGTH = ACCOUNT_TEXT_MAX_LENGTH;

const ELLIPSIS = String.fromCharCode(0x2026);

/** One line, at most `NOTICE_FIELD_MAX_LENGTH` characters, with an ellipsis where it was cut. */
export function clampNoticeText(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > NOTICE_FIELD_MAX_LENGTH ? `${flat.slice(0, NOTICE_FIELD_MAX_LENGTH - 1)}${ELLIPSIS}` : flat;
}

const TYPE_LABELS: Record<string, string> = {
  financial_transaction: 'financial transaction',
  payment_schedule: 'payment schedule',
  property_listing: 'property listing',
  staff_account: 'staff account',
  schedule_cancellation: 'schedule cancellation',
  property_transfer: 'property transfer',
  reservation_cancellation: 'reservation cancellation',
  transaction_void: 'transaction void',
};

export function pendingApprovalTypeLabel(type: string): string {
  // `type` is submitter-written too; an unknown one is shown, but clamped like any other field.
  return TYPE_LABELS[type] ?? clampNoticeText(String(type).replace(/_/g, ' '));
}

type ItemDetail = { subject: string; extras: string[] };

const text = (data: Record<string, unknown>, key: string): string => {
  const value = data[key];
  return typeof value === 'string' ? clampNoticeText(value) : '';
};

const amount = (data: Record<string, unknown>, key: string): number | null => {
  const value = data[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

/** Who or what the item is about, plus the facts that tell two items of the same kind apart. */
export function describePendingApprovalItem(type: string, data: unknown): ItemDetail {
  const d = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  switch (type) {
    case 'financial_transaction': {
      const kind = text(d, 'type');
      const value = amount(d, 'amount');
      // A refund is stored signed by the route; the request carries the magnitude. Only an
      // adjustment is genuinely signed, so only it keeps its sign here.
      const shown = value === null ? '' : formatCurrency(kind === 'adjustment' ? value : Math.abs(value));
      return { subject: text(d, 'customerName'), extras: [kind, shown].filter(Boolean) };
    }
    case 'payment_schedule': {
      const total = amount(d, 'totalPrice');
      return {
        subject: text(d, 'customerName'),
        extras: [text(d, 'propertyName'), total === null ? '' : formatCurrency(total)].filter(Boolean),
      };
    }
    case 'property_listing': {
      const name = text(d, 'name');
      return { subject: name ? `"${name}"` : '', extras: [] };
    }
    case 'staff_account':
      return { subject: text(d, 'name'), extras: [text(d, 'role'), text(d, 'email')].filter(Boolean) };
    case 'schedule_cancellation':
      return { subject: text(d, 'customerName'), extras: [text(d, 'propertyName'), 'non-payment'].filter(Boolean) };
    case 'reservation_cancellation':
      return { subject: text(d, 'customerName'), extras: [text(d, 'propertyName')].filter(Boolean) };
    case 'transaction_void': {
      const value = amount(d, 'amount');
      return { subject: text(d, 'customerName'), extras: [text(d, 'transactionType'), value === null ? '' : formatCurrency(value), 'voided'].filter(Boolean) };
    }
    case 'property_transfer': {
      const to = text(d, 'toCustomerName');
      return { subject: text(d, 'customerName'), extras: [text(d, 'propertyName'), to ? `to ${to}` : ''].filter(Boolean) };
    }
    default:
      return { subject: '', extras: [] };
  }
}

export function buildPendingDecisionMessage(
  type: string,
  data: unknown,
  decision: 'approved' | 'rejected',
  approverName: string,
  rejectionReason?: string
): string {
  const { subject, extras } = describePendingApprovalItem(type, data);
  const facts = extras.join(', ');
  const item = subject ? ` for ${subject}${facts ? ` (${facts})` : ''}` : facts ? ` (${facts})` : '';
  const by = approverName.trim() ? ` by ${approverName.trim()}` : '';
  const reason = rejectionReason?.trim() ? ` Reason: ${rejectionReason.trim()}` : '';
  return `Your ${pendingApprovalTypeLabel(type)} request${item} was ${decision}${by}.${reason}`;
}

const CUSTOMER_TRANSACTION_TITLES: Record<string, string> = {
  payment: 'Payment Recorded',
  reservation: 'Reservation Recorded',
  refund: 'Refund Recorded',
  adjustment: 'Account Adjustment',
};

/**
 * The notice the CUSTOMER gets once their transaction or payment schedule is approved (QA
 * 2026-10-20: "the notification is not working after a transaction is recorded" -- only the
 * accountant was told). Built from the pending document's `data` like the submitter's notice, so
 * every field is clamped. Null for any other type, or when the data names no customer.
 */
export function buildCustomerApprovalNotice(type: string, data: unknown): { title: string; message: string } | null {
  const d = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const property = text(d, 'propertyName');
  const forProperty = property ? ` for ${property}` : '';
  if (type === 'financial_transaction') {
    const kind = text(d, 'type');
    const value = amount(d, 'amount');
    const shown = value === null ? '' : formatCurrency(kind === 'adjustment' ? value : Math.abs(value));
    const title = CUSTOMER_TRANSACTION_TITLES[kind] ?? 'Transaction Recorded';
    const what = kind ? `${kind}${shown ? ` of ${shown}` : ''}` : `transaction${shown ? ` of ${shown}` : ''}`;
    return { title, message: `Your ${what}${forProperty} was recorded. See your Balance for details.` };
  }
  if (type === 'payment_schedule') {
    return { title: 'Payment Schedule Ready', message: `Your payment schedule${forProperty} is ready. See your Balance for the due dates.` };
  }
  if (type === 'schedule_cancellation') {
    return {
      title: 'Payment Schedule Cancelled',
      message: `Your payment schedule${forProperty} was cancelled for non-payment. Payments you already made stay on your Balance. For details, contact the Philstar office.`,
    };
  }
  if (type === 'reservation_cancellation') {
    return {
      title: 'Reservation Cancelled',
      message: `Your reservation${forProperty} was cancelled. Payments you already made stay on your Balance. For details, contact the Philstar office.`,
    };
  }
  if (type === 'transaction_void') {
    const kind = text(d, 'transactionType') || 'transaction';
    const value = amount(d, 'amount');
    const reason = text(d, 'reason');
    return {
      title: 'Transaction Voided',
      message: `A ${kind}${value === null ? '' : ` of ${formatCurrency(value)}`}${forProperty} on your account was voided${reason ? `: ${reason}` : ''}. See your Balance for details.`,
    };
  }
  if (type === 'property_transfer') {
    return {
      title: 'Property Transferred',
      message: `${property || 'Your property'} was transferred to another account, with its payment schedule and payments. For details, contact the Philstar office.`,
    };
  }
  return null;
}

/** The notice the customer RECEIVING a transferred house gets (team QA 2026-10-26). */
export function buildTransferRecipientNotice(data: unknown): { title: string; message: string } {
  const d = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const property = text(d, 'propertyName');
  return {
    title: 'Property Transferred to You',
    message: `${property || 'A property'} was transferred to your account, with its payment schedule and payments. See your Balance for the due dates.`,
  };
}

const ACTIVITY_NOTICES: Record<string, { title: string; label: string; roles: string[] }> = {
  financial_transaction: { title: 'Transaction Recorded', label: 'a transaction', roles: ['owner', 'director'] },
  payment_schedule: { title: 'Payment Schedule Created', label: 'a payment schedule', roles: ['owner', 'director'] },
  schedule_cancellation: { title: 'Payment Schedule Cancelled', label: 'a schedule cancellation', roles: ['owner', 'director'] },
  property_transfer: { title: 'Property Transferred', label: 'a property transfer', roles: ['owner', 'director'] },
  reservation_cancellation: { title: 'Reservation Cancelled', label: 'a reservation cancellation', roles: ['owner', 'director'] },
  transaction_void: { title: 'Transaction Voided', label: 'a transaction void', roles: ['owner', 'director'] },
  // The brokers and marketing sell and promote a new listing, so they hear about it too.
  property_listing: { title: 'New Property Listing', label: 'the listing', roles: ['owner', 'director', 'broker', 'marketing'] },
};

/**
 * What the Owner and Director (and, for a listing, the broker and marketing) are told once an
 * accountant's own record is carried out (mock defense 2026-10-21, M1: since #160 nothing waits for
 * the Owner, so nobody heard of a record at all). Null for any other type.
 */
export function buildActivityNotice(type: string, data: unknown, actorName: string): { roles: string[]; title: string; message: string } | null {
  const notice = ACTIVITY_NOTICES[type];
  if (!notice) return null;
  const { subject, extras } = describePendingApprovalItem(type, data);
  const facts = extras.join(', ');
  const who = actorName.trim() || 'The accountant';
  const message = type === 'property_listing'
    ? `${who} added ${subject ? `the listing ${subject}` : 'a property listing'}.`
    : `${who} recorded ${notice.label}${subject ? ` for ${subject}` : ''}${facts ? ` (${facts})` : ''}.`;
  return { roles: notice.roles, title: notice.title, message };
}
