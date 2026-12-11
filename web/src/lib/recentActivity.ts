import type { ComponentType } from "react";
import {
  Users,
  Calendar,
  Building2,
  ClipboardCheck,
  Activity,
  Banknote,
  FileText,
  MessageSquare,
} from "lucide-react";
import type { InquiryRecord } from "@/lib/inquiries";
import type { AppointmentRecord } from "@/lib/appointments";
import type { PropertyRecord } from "@/lib/properties";
import type { FinancialTransactionRecord, PaymentScheduleRecord } from "@/lib/financial";
import { formatCurrency } from "@/lib/currency";
import { formatDate } from "@/lib/dateFormat";
import type { StatusDomain } from "@/lib/statusColors";
import type { PendingApproval } from "@/types/pendingApproval";
import type { DocumentRequestRecord } from "@/lib/documentRequests";
import type { QuotationRecord } from "@/lib/quotations";

export type DashboardUserRecord = {
  id: string;
  name: string;
  email: string;
  role: string;
  archived?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  archivedAt?: Date | null;
  restoredAt?: Date | null;
  joinDate?: string;
};

export type PropertyRecordWithTimestamps = PropertyRecord & {
  createdAt?: Date;
  updatedAt?: Date;
};

export type InteriorRequest = {
  id: string;
  userId?: string;
  clientName: string;
  propertyName: string;
  details: string;
  status: "Pending" | "Approved" | "Rejected";
  createdAt?: Date;
  updatedAt?: Date;
  respondedBy?: string;
  respondedByName?: string;
};

/**
 * Who performed an activity, taken only from a field the record itself stores (§7.2: the Director
 * reviews what brokers, accountants, marketing coordinators and customers did). `role` is a
 * `users/{uid}.role` value, absent when the record names a person but not their role and the
 * account is not among the loaded users. A record with no such field gets no actor at all --
 * guessing one from the department or the status would put a name on an action nobody recorded.
 */
export type ActivityActor = { name: string; role?: string };

export type RecentActivityItem = {
  id: string;
  title: string;
  description: string;
  source: string;
  badgeText: string;
  badgeVariant: "default" | "secondary" | "destructive" | "outline";
  /**
   * Set when `badgeText` is a STATUS rather than a label. The dashboards then draw it as the status
   * mark (`ActivityBadge` -> `DomainStatus` / `PropertyStatus`) instead of a Badge, whose filled
   * variants gave a "New" inquiry a red chip here and an amber swatch everywhere else (final
   * review of the UI overhaul, #11). Role labels ("Broker") and kinds ("Schedule") leave it unset.
   */
  status?: { domain: StatusDomain | "property"; value: string; label?: string };
  timestamp: Date;
  icon: ComponentType<{ className?: string }>;
  actor?: ActivityActor;
};

export const coerceDate = (value: unknown): Date | undefined => {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  if (typeof value === "object") {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === "function") {
      return candidate.toDate();
    }
    if (typeof candidate.seconds === "number") {
      return new Date(candidate.seconds * 1000);
    }
  }
  return undefined;
};

export const hasMeaningfulUpdate = (createdAt?: Date, updatedAt?: Date) =>
  Boolean(createdAt && updatedAt && Math.abs(updatedAt.getTime() - createdAt.getTime()) > 1000);

export const parseDateOnly = (value?: string) => {
  if (!value?.trim()) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

export const formatRoleLabel = (role: string) => {
  switch (role) {
    case "owner":
      return "Owner";
    case "director":
      return "Director";
    case "broker":
      return "Broker";
    case "accountant":
      return "Accountant";
    case "marketing":
      return "Marketing Coordinator";
    case "client":
      return "Customer";
    default:
      return "User";
  }
};

/** "14:00" -> "2:00 PM"; anything that is not a stored HH:mm passes through untouched. */
const readerTime = (time: string): string => {
  const match = /^(\d{1,2}):(\d{2})$/.exec((time ?? "").trim());
  if (!match || Number(match[1]) > 23) return time;
  const hours = Number(match[1]);
  return `${hours % 12 === 0 ? 12 : hours % 12}:${match[2]} ${hours >= 12 ? "PM" : "AM"}`;
};

export const formatActivityTimestamp = (value: Date) =>
  new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(value);

export type RoleCounts = {
  directors: number;
  brokers: number;
  accountants: number;
  marketing: number;
  clients: number;
};

export const computeActiveInactiveSummary = (
  roleCounts: RoleCounts,
  userRecords: DashboardUserRecord[]
): { active: number; archived: number } => {
  const managedRoles = new Set(['director', 'broker', 'accountant', 'marketing', 'client']);
  const totalManaged =
    roleCounts.directors + roleCounts.brokers + roleCounts.accountants + roleCounts.marketing + roleCounts.clients;
  const archived = userRecords.filter((user) => managedRoles.has(user.role) && user.archived).length;
  return { active: totalManaged - archived, archived };
};

export type AccountTally = { total: number; active: number; archived: number };

/**
 * QA #12: the count behind a tile that says "Active". The Director's "Active Customers" and
 * "Staff Accounts" and the Owner's "Active directors" all counted archived accounts too, so the
 * label claimed something the number did not measure. Takes ONE role's list (the dashboards
 * already build one per role), so a doc with no `role` field -- which `DashboardUserRecord`
 * defaults to "client" -- cannot leak in the way it did for `computeActiveInactiveSummary`.
 * Only an explicit `archived: true` counts as archived, matching every archive toggle.
 */
export const tallyAccounts = (accounts: ReadonlyArray<{ archived?: boolean }>): AccountTally => {
  const archived = accounts.filter((account) => account.archived === true).length;
  return { total: accounts.length, active: accounts.length - archived, archived };
};

export const formatActivityMoney = formatCurrency;

export const mapInquiryRecord = (entry: { id: string; data: (options?: { serverTimestamps?: 'estimate' }) => Record<string, unknown> }): InquiryRecord => {
  const data = entry.data({ serverTimestamps: 'estimate' }) as Partial<InquiryRecord>;
  return {
    id: entry.id,
    userId: typeof data.userId === "string" ? data.userId : undefined,
    clientName: data.clientName ?? "",
    clientEmail: data.clientEmail ?? "",
    propertyId: data.propertyId ?? "",
    propertyName: data.propertyName ?? "",
    message: data.message ?? "",
    date: data.date ?? "",
    status: (data.status as InquiryRecord["status"]) ?? "New",
    response: data.response,
    handledBy: typeof data.handledBy === "string" ? data.handledBy : undefined,
    createdAt: coerceDate((data as { createdAt?: unknown }).createdAt),
    updatedAt: coerceDate((data as { updatedAt?: unknown }).updatedAt),
    respondedAt: coerceDate((data as { respondedAt?: unknown }).respondedAt),
    resolvedAt: coerceDate((data as { resolvedAt?: unknown }).resolvedAt),
  };
};

export const mapAppointmentRecord = (entry: { id: string; data: (options?: { serverTimestamps?: 'estimate' }) => Record<string, unknown> }): AppointmentRecord => {
  const data = entry.data({ serverTimestamps: 'estimate' }) as Partial<AppointmentRecord>;
  const createdAt = coerceDate((data as { createdAt?: unknown }).createdAt);
  return {
    id: entry.id,
    userId: typeof data.userId === "string" ? data.userId : "",
    clientName: data.clientName ?? "",
    clientEmail: data.clientEmail ?? "",
    propertyId: data.propertyId ?? "",
    propertyName: data.propertyName ?? "",
    date: data.date ?? "",
    time: data.time ?? "",
    status: (data.status as AppointmentRecord["status"]) ?? "Pending",
    type: (data.type as AppointmentRecord["type"]) ?? "Viewing",
    // The Director's team filter reads it; dropping it made every appointment a broker's.
    department: data.department === "accountant" || data.department === "marketing" || data.department === "broker" ? data.department : undefined,
    notes: typeof data.notes === "string" ? data.notes : undefined,
    contact: typeof data.contact === "string" ? data.contact : undefined,
    responseNote: typeof data.responseNote === "string" ? data.responseNote : undefined,
    handledBy: typeof data.handledBy === "string" ? data.handledBy : undefined,
    createdAt,
    updatedAt: coerceDate((data as { updatedAt?: unknown }).updatedAt),
    requestedAt: coerceDate((data as { requestedAt?: unknown }).requestedAt) ?? createdAt,
    approvedAt: coerceDate((data as { approvedAt?: unknown }).approvedAt),
    cancelledAt: coerceDate((data as { cancelledAt?: unknown }).cancelledAt),
    completedAt: coerceDate((data as { completedAt?: unknown }).completedAt),
    persisted: true,
  };
};

export const mapPropertyRecordWithTimestamps = (
  entry: { id: string; data: (options?: { serverTimestamps?: 'estimate' }) => Record<string, unknown> }
): PropertyRecordWithTimestamps => {
  const data = entry.data({ serverTimestamps: 'estimate' }) as Partial<PropertyRecordWithTimestamps>;
  const coordinates =
    data.coordinates &&
    typeof data.coordinates === "object" &&
    typeof (data.coordinates as { lat?: unknown }).lat === "number" &&
    typeof (data.coordinates as { lng?: unknown }).lng === "number"
      ? (data.coordinates as { lat: number; lng: number })
      : { lat: 0, lng: 0 };

  return {
    id: entry.id,
    name: data.name ?? "Untitled",
    location: data.location ?? "",
    coordinates,
    price: Number(data.price ?? 0),
    type: data.type ?? "Property",
    status: (data.status as PropertyRecordWithTimestamps["status"]) ?? "Available",
    description: data.description ?? "",
    image: typeof data.image === "string" ? data.image : "",
    features: Array.isArray(data.features)
      ? data.features.filter((item): item is string => typeof item === "string")
      : [],
    createdAt: coerceDate((data as { createdAt?: unknown }).createdAt),
    updatedAt: coerceDate((data as { updatedAt?: unknown }).updatedAt),
  };
};

export type BuildRecentActivityInput = {
  userRecords: DashboardUserRecord[];
  /**
   * Who an actor uid resolves to. Defaults to `userRecords`, but a dashboard that hides the demo staff
   * from its account lists must still pass them here, or their work is attributed to nobody and the
   * "who acted" filter shows nothing for that role (2026-11-05: Marketing was always empty).
   */
  actorDirectory?: ReadonlyArray<{ id: string; name: string; role: string }>;
  inquiries: InquiryRecord[];
  appointments: AppointmentRecord[];
  transactions: FinancialTransactionRecord[];
  paymentSchedules: PaymentScheduleRecord[];
  properties: PropertyRecordWithTimestamps[];
  interiors: InteriorRequest[];
  /** Approval requests of any status: the accountant's SOD submissions and their decisions. */
  approvals?: PendingApproval[];
  /** Mock defense 2026-10-21 (M3): the Director sees every activity, these two included. */
  documentRequests?: DocumentRequestRecord[];
  quotations?: QuotationRecord[];
  /** Keep only items whose recorded actor has this role. Applied BEFORE the 12-item cap. */
  actorRole?: ActivityActorFilter;
};

/** The actor-role filter on the Director's feed, in the order the scope names them. */
export const ACTIVITY_ACTOR_FILTERS = [
  { value: "all", label: "Everyone" },
  { value: "client", label: "Customers" },
  { value: "broker", label: "Brokers" },
  { value: "accountant", label: "Accountants" },
  { value: "marketing", label: "Marketing coordinators" },
] as const;

export type ActivityActorFilter = (typeof ACTIVITY_ACTOR_FILTERS)[number]["value"];

/** "by Ana Cruz (Accountant)", or "by Ana Cruz" when the record does not say which role. */
export const describeActivityActor = (actor: ActivityActor): string =>
  actor.role ? `by ${actor.name} (${formatRoleLabel(actor.role)})` : `by ${actor.name}`;

export const buildRecentActivityItems = ({
  userRecords,
  inquiries,
  appointments,
  transactions,
  paymentSchedules,
  properties,
  interiors,
  approvals = [],
  documentRequests = [],
  quotations = [],
  actorRole = "all",
  actorDirectory = userRecords,
}: BuildRecentActivityInput): RecentActivityItem[] => {
  const items: RecentActivityItem[] = [];
  const roleById = new Map(actorDirectory.map((user) => [user.id, user.role]));
  const nameById = new Map(actorDirectory.map((user) => [user.id, user.name]));
  const actorOf = (name: unknown, role?: unknown, uid?: unknown): ActivityActor | undefined => {
    // A loaded account's own name beats a stored one; a bare `handledBy` uid is resolved only this way.
    if (typeof uid === "string" && nameById.get(uid)?.trim()) name = nameById.get(uid);
    if (typeof name !== "string" || !name.trim()) return undefined;
    const knownRole =
      typeof role === "string" && role ? role : typeof uid === "string" ? roleById.get(uid) : undefined;
    return knownRole ? { name: name.trim(), role: knownRole } : { name: name.trim() };
  };

  userRecords.forEach((user) => {
    const roleLabel = formatRoleLabel(user.role);
    const createdAt = user.createdAt ?? parseDateOnly(user.joinDate);

    if (user.archived && user.archivedAt) {
      items.push({
        id: `user-archived-${user.id}`,
        title: `${roleLabel} archived`,
        description: `${user.name} (${user.email || "No email"}) was archived in account management.`,
        source: "Accounts",
        badgeText: "Archived",
        badgeVariant: "secondary",
        status: { domain: "account", value: "archived", label: "Archived" },
        timestamp: user.archivedAt,
        icon: Users,
      });
      return;
    }

    if (!user.archived && user.restoredAt) {
      items.push({
        id: `user-restored-${user.id}`,
        title: `${roleLabel} restored`,
        description: `${user.name} regained access to the website modules.`,
        source: "Accounts",
        badgeText: "Restored",
        badgeVariant: "default",
        status: { domain: "account", value: "active", label: "Restored" },
        timestamp: user.restoredAt,
        icon: Users,
      });
      return;
    }

    if (createdAt) {
      items.push({
        id: `user-created-${user.id}`,
        title: `${roleLabel} account created`,
        description: `${user.name} (${user.email || "No email"}) was added to the system.`,
        source: "Accounts",
        badgeText: roleLabel,
        badgeVariant: user.role === "client" ? "outline" : "default",
        timestamp: createdAt,
        icon: Users,
      });
    }
  });

  inquiries.forEach((inquiry) => {
    const createdAt = inquiry.createdAt ?? parseDateOnly(inquiry.date);
    const updatedAt = inquiry.updatedAt;
    const timestamp = updatedAt ?? createdAt;
    if (!timestamp) return;

    const title =
      inquiry.status === "Resolved"
        ? "Inquiry resolved"
        : inquiry.status === "In Progress" || hasMeaningfulUpdate(createdAt, updatedAt)
          ? "Inquiry updated"
          : "New inquiry received";

    items.push({
      id: `inquiry-${inquiry.id}`,
      // The asking is the customer's; a reply names its responder since replies are stamped (2026-10-18).
      actor: title === "New inquiry received" ? actorOf(inquiry.clientName, "client") : actorOf(undefined, undefined, inquiry.handledBy),
      title,
      description: `${inquiry.clientName} asked about ${inquiry.propertyName || "a property"}.`,
      source: "Inquiries",
      badgeText: inquiry.status,
      status: { domain: "inquiry", value: inquiry.status },
      badgeVariant:
        inquiry.status === "New"
          ? "destructive"
          : inquiry.status === "Resolved"
            ? "default"
            : "secondary",
      timestamp,
      icon: MessageSquare,
    });
  });

  appointments.forEach((appointment) => {
    const timestamp =
      appointment.status === "Completed"
        ? appointment.completedAt ?? appointment.updatedAt ?? appointment.requestedAt ?? appointment.createdAt
        : appointment.status === "Cancelled"
          ? appointment.cancelledAt ?? appointment.updatedAt ?? appointment.requestedAt ?? appointment.createdAt
          : appointment.status === "Confirmed"
            ? appointment.approvedAt ?? appointment.updatedAt ?? appointment.requestedAt ?? appointment.createdAt
            : appointment.requestedAt ?? appointment.createdAt ?? appointment.updatedAt;
    if (!timestamp) return;

    const title =
      appointment.status === "Confirmed"
        ? "Appointment confirmed"
        : appointment.status === "Cancelled"
          ? "Appointment cancelled"
          : appointment.status === "Completed"
            ? "Appointment completed"
            : "Appointment requested";

    items.push({
      id: `appointment-${appointment.id}`,
      // A request (or a customer's reschedule, which returns it to Pending) is the customer's; a
      // confirmation or completion names the staff member stamped on it (older ones: nobody). A
      // cancellation names nobody: the customer may have cancelled after a staff confirmation.
      actor:
        appointment.status === "Pending"
          ? actorOf(appointment.clientName, "client")
          : appointment.status === "Confirmed" || appointment.status === "Completed"
            ? actorOf(undefined, undefined, appointment.handledBy)
            : undefined,
      title,
      description: `${appointment.clientName} · ${appointment.propertyName || "No property selected"} · ${formatDate(appointment.date)} at ${readerTime(appointment.time)}`,
      source: "Appointments",
      badgeText: appointment.status,
      status: { domain: "appointment", value: appointment.status },
      badgeVariant:
        appointment.status === "Pending"
          ? "secondary"
          : appointment.status === "Confirmed"
            ? "default"
            : appointment.status === "Cancelled"
              ? "destructive"
              : "outline",
      timestamp,
      icon: Calendar,
    });
  });

  transactions.forEach((transaction) => {
    const timestamp = transaction.processedAt ?? transaction.createdAt;
    if (!timestamp) return;
    const typeLabel =
      transaction.type === "reservation"
        ? "Reservation recorded"
        : transaction.type === "refund"
          ? "Refund recorded"
          : transaction.type === "adjustment"
            ? "Balance adjustment recorded"
            : "Payment recorded";

    items.push({
      id: `transaction-${transaction.id}`,
      // processedBy is whoever executed it: the approver of the accountant's SOD request.
      actor: actorOf(transaction.processedByName, undefined, transaction.processedBy),
      title: transaction.status === "cancelled" ? "Transaction cancelled" : typeLabel,
      description: `${transaction.customerName || transaction.customerEmail || "Customer"} · ${transaction.propertyName || "No property linked"} · ${formatActivityMoney(Math.abs(transaction.amount))}`,
      source: "Financials",
      badgeText: transaction.status === "cancelled" ? "Cancelled" : "Transaction",
      badgeVariant: transaction.status === "cancelled" ? "destructive" : "default",
      status: transaction.status === "cancelled" ? { domain: "transaction", value: "cancelled", label: "Cancelled" } : undefined,
      timestamp,
      icon: Banknote,
    });
  });

  paymentSchedules.forEach((schedule) => {
    const timestamp = schedule.updatedAt ?? schedule.createdAt;
    if (!timestamp) return;

    items.push({
      id: `schedule-${schedule.id}`,
      actor: actorOf(schedule.createdByName, undefined, schedule.createdBy),
      title: hasMeaningfulUpdate(schedule.createdAt, schedule.updatedAt)
        ? "Payment schedule updated"
        : "Payment schedule created",
      description: `${schedule.customerName || schedule.customerEmail || "Customer"} · ${schedule.propertyName || "Property"} · ${schedule.termMonths} months`,
      source: "Financials",
      badgeText: "Schedule",
      badgeVariant: "outline",
      timestamp,
      icon: ClipboardCheck,
    });
  });

  properties.forEach((property) => {
    const timestamp = property.updatedAt ?? property.createdAt;
    if (!timestamp) return;

    items.push({
      id: `property-${property.id}`,
      title: hasMeaningfulUpdate(property.createdAt, property.updatedAt) ? "Property updated" : "Property added",
      description: `${property.name} · ${property.location} · ${property.status}`,
      source: "Properties",
      badgeText: property.status,
      status: { domain: "property", value: property.status },
      badgeVariant:
        property.status === "Available"
          ? "default"
          : property.status === "Reserved"
            ? "secondary"
            : "outline",
      timestamp,
      icon: Building2,
    });
  });

  interiors.forEach((request) => {
    const timestamp = request.updatedAt ?? request.createdAt;
    if (!timestamp) return;

    items.push({
      id: `interior-${request.id}`,
      actor:
        request.status === "Pending"
          ? actorOf(request.clientName, "client")
          : actorOf(request.respondedByName, undefined, request.respondedBy),
      title:
        request.status === "Approved"
          ? "Interior request approved"
          : request.status === "Rejected"
            ? "Interior request rejected"
            : "Interior request submitted",
      description: `${request.clientName} · ${request.propertyName}`,
      source: "Interior Requests",
      badgeText: request.status,
      status: { domain: "interior", value: request.status },
      badgeVariant:
        request.status === "Pending"
          ? "secondary"
          : request.status === "Approved"
            ? "default"
            : "destructive",
      timestamp,
      icon: Activity,
    });
  });

  const DOCUMENT_TITLES: Record<string, string> = {
    requested: "Document requested",
    approved: "Document request approved",
    rejected: "Document request rejected",
    delivered: "Document delivered",
    cancelled: "Document request cancelled",
  };
  documentRequests.forEach((request) => {
    const timestamp = request.respondedAt ?? request.cancelledAt ?? request.updatedAt ?? request.createdAt;
    if (!timestamp) return;
    // Asking and withdrawing are the customer's; every other step is the staff member who answered.
    const byCustomer = request.status === "requested" || request.status === "cancelled";
    items.push({
      id: `document-${request.id}`,
      actor: byCustomer ? actorOf(request.customerName, "client") : actorOf(request.respondedByName, undefined, request.respondedBy),
      title: DOCUMENT_TITLES[request.status] ?? "Document request updated",
      description: `${request.customerName || request.customerEmail || "Customer"} · ${request.documentType}`,
      source: "Documents",
      badgeText: request.status,
      badgeVariant: request.status === "rejected" ? "destructive" : "outline",
      status: { domain: "request", value: request.status },
      timestamp,
      icon: FileText,
    });
  });

  quotations.forEach((quotation) => {
    const timestamp = quotation.respondedAt ?? quotation.createdAt;
    if (!timestamp) return;
    const answered = quotation.status === "accepted" || quotation.status === "declined";
    items.push({
      id: `quotation-${quotation.id}`,
      actor: answered ? actorOf(quotation.customerName, "client") : actorOf(quotation.createdByName, undefined, quotation.createdBy),
      title: quotation.status === "accepted" ? "Quotation accepted" : quotation.status === "declined" ? "Quotation declined" : "Quotation issued",
      description: `${quotation.customerName || quotation.customerEmail || "Customer"} · ${quotation.propertyName || "Property"} · ${formatActivityMoney(quotation.totalPrice)}`,
      source: "Quotations",
      badgeText: quotation.status,
      badgeVariant: quotation.status === "declined" ? "destructive" : "outline",
      status: { domain: "quotation", value: quotation.status },
      timestamp,
      icon: FileText,
    });
  });

  approvals.forEach((approval) => {
    const summary = approval.summary || "Approval request";
    const submittedAt = coerceDate(approval.submittedAt);
    if (submittedAt) {
      items.push({
        id: `approval-submitted-${approval.id}`,
        title: "Approval requested",
        description: summary,
        source: "Approvals",
        badgeText: "Request",
        badgeVariant: "outline",
        timestamp: submittedAt,
        icon: ClipboardCheck,
        actor: actorOf(approval.submittedByName, approval.submittedByRole, approval.submittedBy),
      });
    }
    const reviewedAt = coerceDate(approval.reviewedAt);
    if (reviewedAt && (approval.status === "approved" || approval.status === "rejected")) {
      items.push({
        id: `approval-reviewed-${approval.id}`,
        title: approval.status === "approved" ? "Request approved" : "Request rejected",
        description: approval.rejectionReason ? `${summary} · ${approval.rejectionReason}` : summary,
        source: "Approvals",
        badgeText: approval.status === "approved" ? "Approved" : "Rejected",
        badgeVariant: approval.status === "approved" ? "default" : "destructive",
        status: { domain: "approval", value: approval.status },
        timestamp: reviewedAt,
        icon: ClipboardCheck,
        actor: actorOf(approval.reviewedByName, undefined, approval.reviewedBy),
      });
    }
  });

  return items
    .filter((item) => actorRole === "all" || item.actor?.role === actorRole)
    // Newest first and uncapped: the dashboards page through it (mock defense 2026-10-21).
    .sort((left, right) => right.timestamp.getTime() - left.timestamp.getTime());
};
