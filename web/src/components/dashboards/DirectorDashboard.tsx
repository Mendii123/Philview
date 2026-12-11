'use client';
import { ReauthDialog } from '../ReauthDialog';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button, buttonVariants } from '../ui/button';
import { Badge } from '../ui/badge';
import { ActivityBadge } from '../ActivityBadge';
import { Input } from '../ui/input';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { DashboardEmptyState } from '../ui/dashboard-empty-state';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../ui/alert-dialog';
import { Textarea } from '../ui/textarea';
import {
  Users,
  Calendar,
  Building2,
  ClipboardCheck,
  Activity,
  Bell,
  CheckCircle,
  XCircle,
  UserPlus,
  Eye,
  EyeOff,
  MessageSquare,
  AlertTriangle,
  Sofa,
  CalendarClock,
  Banknote,
  Wallet,
  SearchX,
} from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { PropertyStatus } from '../PropertyStatus';
import { DomainStatus } from '../DomainStatus';
import { PageHeader } from '../PageHeader';
import { formatDate, formatDateTime } from '@/lib/dateFormat';
import type { InquiryRecord } from '@/lib/inquiries';
import { formatAppointmentTime, type AppointmentRecord } from '@/lib/appointments';
import { newestFirst, recordTime } from '@/lib/newestFirst';
import { timeToResolution } from '@/lib/timeToResolution';
import { RecordDates } from '../RecordDates';
import { PropertySummary } from '../PropertySummary';
import { BALANCE_PERIODS, BALANCE_SORTS, balanceView, type BalancePeriod, type BalanceSort } from '@/lib/balanceView';
import { JoinedDate } from '../JoinedDate';
import { CustomerOverviewSheet } from '../CustomerOverviewSheet';
import { customerOverview } from '@/lib/customerOverview';
import { mapDocumentRequestDoc, type DocumentRequestRecord } from '@/lib/documentRequests';
import { mapQuotationDoc, type QuotationRecord } from '@/lib/quotations';
import { typePersonName } from '@/lib/personName';
import {
  mapFinancialTransactionDoc,
  mapPaymentScheduleDoc,
  subscribeToAccountBalances,
  type AccountBalanceRecord,
  type FinancialTransactionRecord,
  type PaymentScheduleRecord,
} from '@/lib/financial';
import { subscribeToApprovalHistory, withdrawPendingApproval } from '@/lib/pendingApprovals';
import { db, auth } from '@/lib/firebaseClient';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { createNotification } from '@/lib/notifications';
import { respondToInteriorRequest } from '@/lib/interiors';
import { takeNotificationFocus } from '@/lib/notificationFocus';
import { useGuardedWrite } from '@/lib/useGuardedWrite';
import { ACCOUNT_TEXT_MAX_LENGTH } from '@/lib/accountFieldLimits';
import { buildStaffEmail } from '@/lib/staffEmail';
import { StaffEmailInput } from '../StaffEmailInput';
import { StaffMailForwardLine } from '../StaffMailForwardLine';
import { ACCOUNTANT_ACTIVITY_TYPES } from '@/lib/approvalScope';
import { AccountantActivityLog } from '../AccountantActivityLog';
import { describeTempPassword } from '@/lib/tempPassword';
import { validateForwardTo, type MailForwardState } from '@/lib/staffMailForward';
import { readStaffCredentials, type StaffCredentials } from '@/lib/staffAccounts';
import { type CredentialsMail, readCredentialsMail } from '@/lib/staffWelcomeEmail';
import { StaffCredentialsDialog } from '../StaffCredentialsDialog';
import { setStaffMailEnabled, useStaffMailStatuses } from '@/lib/staffMailClient';
import { syncArchivedSignIn } from '@/lib/accountsClient';
import { ExpandableList } from '../ExpandableList';
import { PagedList } from '../PagedList';
import { SearchablePagedList } from '../SearchablePagedList';
import { roleSectionTitle, sortStaffByRole } from '@/lib/listFilter';

/** `useGuardedWrite` keys on a row id; the staff form is a single surface, so it gets a constant. */
const STAFF_ACCOUNT_KEY = 'staff-account-request';
import { InteriorLayoutPreview } from '@/components/InteriorLayoutPreview';
import { formatCurrency } from '@/lib/currency';
import { useMoneyFormatter } from '@/lib/moneyVisibility';
import type { User } from '@/types/user';
import type { PendingApproval } from '@/types/pendingApproval';
import { toast } from 'sonner';
import { Notice } from '@/components/Notice';
import {
  buildRecentActivityItems,
  describeActivityActor,
  ACTIVITY_ACTOR_FILTERS,
  type ActivityActorFilter,
  tallyAccounts,
  mapInquiryRecord,
  mapAppointmentRecord,
  mapPropertyRecordWithTimestamps,
  coerceDate,
  parseDateOnly,
  type RecentActivityItem,
  type DashboardUserRecord,
  type PropertyRecordWithTimestamps,
} from '@/lib/recentActivity';
import { AnalyticsSection, CategoryBars, TrendLine } from '@/components/DashboardCharts';
import { countBy, monthlyTrend, outstandingBalances, splitBy, STATUS_ORDER } from '@/lib/dashboardAnalytics';
import { isScheduleOverdue } from '@/lib/scheduleOverdue';
import { propertyStatusHue } from '@/lib/statusColors';

interface DirectorDashboardProps {
  currentPage: string;
  currentUser: User;
}

type StaffUser = {
  id: string;
  name: string;
  email: string;
  role: 'broker' | 'accountant' | 'marketing';
  archived?: boolean;
  /** Set while the account still has its temporary password (src/lib/tempPassword.ts). */
  tempPasswordNote?: string | null;
  /** For "Joined <date>" in the lists (mock defense 2026-10-21, M13). */
  createdAt?: unknown;
  joinDate?: unknown;
};

type ClientUser = {
  id: string;
  name: string;
  email: string;
  archived?: boolean;
  createdAt?: unknown;
  joinDate?: unknown;
};

type InteriorRequest = {
  id: string;
  userId?: string;
  clientName: string;
  propertyName: string;
  details: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  createdAt?: Date;
  updatedAt?: Date;
  staffNote?: string;
  respondedBy?: string;
  respondedByName?: string;
  respondedAt?: Date;
};

export function DirectorDashboard({ currentPage, currentUser }: DirectorDashboardProps) {
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [properties, setProperties] = useState<PropertyRecordWithTimestamps[]>([]);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [deletingStaffId, setDeletingStaffId] = useState<string | null>(null);
  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(null);
  const [clients, setClients] = useState<ClientUser[]>([]);
  const [userRecords, setUserRecords] = useState<DashboardUserRecord[]>([]);
  // Every account, demo staff included: who an activity's actor uid is (see `actorDirectory`).
  const [actorDirectory, setActorDirectory] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [transactions, setTransactions] = useState<FinancialTransactionRecord[]>([]);
  const [paymentSchedules, setPaymentSchedules] = useState<PaymentScheduleRecord[]>([]);
  const overdueScheduleCount = paymentSchedules.filter((s) => isScheduleOverdue(s)).length;
  const [accountBalances, setAccountBalances] = useState<AccountBalanceRecord[]>([]);
  const [approvalHistory, setApprovalHistory] = useState<PendingApproval[]>([]);
  const [activityActorFilter, setActivityActorFilter] = useState<ActivityActorFilter>('all');
  // Mock defense 2026-10-21 (M3): every activity, live, and one customer at a time, view only.
  const [documentRequests, setDocumentRequests] = useState<DocumentRequestRecord[]>([]);
  const [quotations, setQuotations] = useState<QuotationRecord[]>([]);
  const [viewedCustomerId, setViewedCustomerId] = useState<string | null>(null);
  const [interiors, setInteriors] = useState<InteriorRequest[]>([]);
  // QA #14: the id, not a copy of the row. The card used to hold a snapshot taken when Review was
  // pressed, so it kept reading "Pending" -- and kept offering Approve -- after the decision landed.
  const [selectedInteriorId, setSelectedInteriorId] = useState<string | null>(null);
  const [interiorStaffNotes, setInteriorStaffNotes] = useState<Record<string, string>>({});
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    forwardTo: '',
    role: 'broker' as StaffUser['role'],
  });
  const canMutateAccounts = true;
  const [accountActionError, setAccountActionError] = useState<string | null>(null);
  const [staffCredentials, setStaffCredentials] = useState<StaffCredentials | null>(null);
  const [credentialsMail, setCredentialsMail] = useState<CredentialsMail | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [myStaffAccountRequests, setMyStaffAccountRequests] = useState<PendingApproval[]>([]);
  const [usersLoadError, setUsersLoadError] = useState<string | null>(null);
  const inquiriesRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef<HTMLDivElement | null>(null);
  const customersRef = useRef<HTMLDivElement | null>(null);
  const unitsRef = useRef<HTMLDivElement | null>(null);
  const confirmedRef = useRef<HTMLDivElement | null>(null);
  const propertiesRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'inquiries'),
      (snap) => {
        const next = snap.docs
          .map(mapInquiryRecord)
          .sort((left, right) => {
            const leftTime =
              left.updatedAt?.getTime() ?? left.createdAt?.getTime() ?? parseDateOnly(left.date)?.getTime() ?? 0;
            const rightTime =
              right.updatedAt?.getTime() ?? right.createdAt?.getTime() ?? parseDateOnly(right.date)?.getTime() ?? 0;
            return rightTime - leftTime;
          });
        setInquiries(newestFirst(next));
      },
      (error) => {
        console.error('Failed to subscribe inquiries', error);
        setInquiries([]);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'appointments'),
      (snap) => {
        const next = snap.docs
          .map(mapAppointmentRecord)
          .sort((left, right) => {
            const leftTime =
              left.updatedAt?.getTime() ??
              left.completedAt?.getTime() ??
              left.cancelledAt?.getTime() ??
              left.approvedAt?.getTime() ??
              left.requestedAt?.getTime() ??
              left.createdAt?.getTime() ??
              0;
            const rightTime =
              right.updatedAt?.getTime() ??
              right.completedAt?.getTime() ??
              right.cancelledAt?.getTime() ??
              right.approvedAt?.getTime() ??
              right.requestedAt?.getTime() ??
              right.createdAt?.getTime() ??
              0;
            return rightTime - leftTime;
          });
        setAppointments(newestFirst(next));
      },
      (error) => {
        console.error('Failed to subscribe appointments', error);
        setAppointments([]);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'properties'),
      (snap) => {
        const next = snap.docs
          .map(mapPropertyRecordWithTimestamps)
          .sort((left, right) => {
            const leftTime = left.updatedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
            const rightTime = right.updatedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
            return rightTime - leftTime;
          });
        setProperties(next);
      },
      (error) => {
        console.error('Failed to subscribe properties', error);
        setProperties([]);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const staffUsers: StaffUser[] = [];
        const clientUsers: ClientUser[] = [];
        const allUsers: DashboardUserRecord[] = [];
        const directory: Array<{ id: string; name: string; role: string }> = [];
        snap.forEach((d) => {
          const data = d.data({ serverTimestamps: 'estimate' }) as {
            role?: string;
            archived?: boolean;
            name?: string;
            email?: string;
            isDemo?: boolean;
            createdAt?: unknown;
            updatedAt?: unknown;
            archivedAt?: unknown;
            restoredAt?: unknown;
            joinDate?: string;
          };
          // QA sweep 2026-10-22: the demo CUSTOMER counts, as it does on the Accountant's and Broker's
          // dashboards (Director showed 1 customer where the Accountant showed 2); demo staff stay hidden.
          directory.push({ id: d.id, name: data.name ?? 'User', role: data.role ?? 'client' });
          if (data.isDemo && data.role !== 'client') return;
          allUsers.push({
            id: d.id,
            name: data.name ?? 'User',
            email: data.email ?? '',
            role: data.role ?? 'client',
            archived: data.archived ?? false,
            createdAt: coerceDate(data.createdAt) ?? parseDateOnly(data.joinDate),
            updatedAt: coerceDate(data.updatedAt),
            archivedAt: coerceDate(data.archivedAt) ?? null,
            restoredAt: coerceDate(data.restoredAt) ?? null,
            joinDate: data.joinDate,
          });
          if (data.role === 'client') {
            clientUsers.push({
              id: d.id,
              name: data.name ?? 'Customer',
              email: data.email ?? '',
              archived: data.archived ?? false,
              createdAt: data.createdAt,
              joinDate: data.joinDate,
            });
          }
          if (data.role === 'broker' || data.role === 'accountant' || data.role === 'marketing') {
            staffUsers.push({
              id: d.id,
              name: data.name ?? 'Staff',
              email: data.email ?? '',
              role: data.role as StaffUser['role'],
              archived: data.archived ?? false,
              createdAt: data.createdAt,
              joinDate: data.joinDate,
              tempPasswordNote: describeTempPassword(data, Date.now()),
            });
          }
        });
        setUsersLoadError(null);
        setStaff(staffUsers);
        setClients(newestFirst(clientUsers));
        setActorDirectory(directory);
        setUserRecords(
          allUsers.sort((left, right) => {
            const leftTime =
              left.restoredAt?.getTime() ??
              left.archivedAt?.getTime() ??
              left.updatedAt?.getTime() ??
              left.createdAt?.getTime() ??
              0;
            const rightTime =
              right.restoredAt?.getTime() ??
              right.archivedAt?.getTime() ??
              right.updatedAt?.getTime() ??
              right.createdAt?.getTime() ??
              0;
            return rightTime - leftTime;
          })
        );
      },
      (error) => {
        console.error('Failed to subscribe to users', error);
        setUsersLoadError('Could not load account records in real time.');
        setUserRecords([]);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'interiors'),
      (snap) => {
        if (snap.empty) {
          setInteriors([]);
          return;
        }
        const loaded: InteriorRequest[] = snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' }) as Partial<InteriorRequest>;
          return {
            id: d.id,
            userId: (data as { userId?: string }).userId,
            clientName: data.clientName ?? 'Customer',
            propertyName: data.propertyName ?? 'Property',
            details: data.details ?? '',
            status: (data.status as InteriorRequest['status']) ?? 'Pending',
            createdAt: coerceDate((data as { createdAt?: unknown }).createdAt),
            updatedAt: coerceDate((data as { updatedAt?: unknown }).updatedAt),
            staffNote: (data as { staffNote?: string }).staffNote,
            respondedBy: (data as { respondedBy?: string }).respondedBy,
            respondedByName: (data as { respondedByName?: string }).respondedByName,
            respondedAt: coerceDate((data as { respondedAt?: unknown }).respondedAt),
          };
        });
        if (loaded.length) {
          setInteriors(
            loaded.sort((left, right) => {
              const leftTime = left.updatedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
              const rightTime = right.updatedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
              return rightTime - leftTime;
            })
          );
        }
      },
      (error) => {
        console.error('Failed to subscribe interior requests', error);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'transactions'),
      (snap) => {
        const next = snap.docs
          .map(mapFinancialTransactionDoc)
          .sort((left, right) => {
            const leftTime = left.processedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
            const rightTime = right.processedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
            return rightTime - leftTime;
          });
        setTransactions(next);
      },
      (error) => {
        console.error('Failed to subscribe transactions', error);
        setTransactions([]);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'paymentSchedules'),
      (snap) => {
        const next = snap.docs
          .map(mapPaymentScheduleDoc)
          .sort((left, right) => {
            const leftTime = left.updatedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
            const rightTime = right.updatedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
            return rightTime - leftTime;
          });
        setPaymentSchedules(next);
      },
      (error) => {
        console.error('Failed to subscribe payment schedules', error);
        setPaymentSchedules([]);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsubDocuments = onSnapshot(
      collection(db, 'documentRequests'),
      (snap) => setDocumentRequests(snap.docs.map(mapDocumentRequestDoc)),
      (error) => {
        console.error('Failed to subscribe document requests', error);
        setDocumentRequests([]);
      }
    );
    const unsubQuotations = onSnapshot(
      collection(db, 'quotations'),
      (snap) => setQuotations(snap.docs.map(mapQuotationDoc)),
      (error) => {
        console.error('Failed to subscribe quotations', error);
        setQuotations([]);
      }
    );
    return () => {
      unsubDocuments();
      unsubQuotations();
    };
  }, []);

  // §7.2 "Account balances": the same aggregate docs the accountant's Outstanding Due tile sums.
  useEffect(
    () =>
      subscribeToAccountBalances(setAccountBalances, (error) => {
        console.error('Failed to subscribe account balances', error);
        setAccountBalances([]);
      }),
    []
  );

  // §7.2 "review actions performed by ... Accountants": every approval request names its submitter.
  useEffect(
    () =>
      subscribeToApprovalHistory(setApprovalHistory, (error) => {
        console.error('Failed to subscribe approval history', error);
        setApprovalHistory([]);
      }),
    []
  );

  useEffect(() => {
    // Every accountant activity record, any status: the Director's view-only Accountant Activity page
    // (src/lib/approvalScope.ts; nothing waits for anyone since 2026-10-21).
    const q = query(collection(db, 'pendingApprovals'), where('type', 'in', [...ACCOUNTANT_ACTIVITY_TYPES]));
    const unsub = onSnapshot(q, (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) } as PendingApproval));
      items.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      setPendingApprovals(items);
    });
    return unsub;
  }, []);

  // Web Testing Backlog S2.2 -- a Director submitting a staff account request had no way to
  // see it again afterward: the "approvals" page above is scoped to requests FROM the
  // accountant, and staff_account requests go to the owner, not back here. The submitter saw
  // a one-time toast and then nothing, which is what "wala lumalabas sa approval" (nothing
  // shows up in approval) was reporting -- the request genuinely reaches the owner (verified
  // live), the gap is the submitter's own visibility into it.
  useEffect(() => {
    const q = query(
      collection(db, 'pendingApprovals'),
      where('type', '==', 'staff_account'),
      where('submittedBy', '==', currentUser.id)
    );
    const unsub = onSnapshot(q, (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) } as PendingApproval));
      items.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      setMyStaffAccountRequests(items);
    });
    return unsub;
  }, [currentUser.id]);

  const availableProperties = useMemo(
    () => properties.filter((p) => p.status === 'Available'),
    [properties]
  );

  // QA #12: the "Active" tiles and list count only accounts that are not archived.
  const staffTally = useMemo(() => tallyAccounts(staff), [staff]);
  const customerTally = useMemo(() => tallyAccounts(clients), [clients]);
  const activeClients = useMemo(() => clients.filter((client) => client.archived !== true), [clients]);

  // What still needs a reply first, then newest: four Resolved rows headed the Recent Inquiries
  // card while ten inquiries were New (QA 2026-10-13).
  const inquiriesNewFirst = useMemo(
    () =>
      [...inquiries].sort(
        (a, b) =>
          Number(b.status === 'New') - Number(a.status === 'New') ||
          recordTime(b) - recordTime(a)
      ),
    [inquiries]
  );

  const overview = useMemo(() => {
    const newInquiries = inquiries.filter((q) => q.status === 'New').length;
    const pendingAppointments = appointments.filter((a) => a.status === 'Pending').length;
    const confirmedAppointments = appointments.filter((a) => a.status === 'Confirmed').length;
    const availableUnits = availableProperties.length;
    return { newInquiries, pendingAppointments, confirmedAppointments, availableUnits };
  }, [appointments, inquiries, availableProperties]);

  const confirmedAppointments = useMemo(() => appointments.filter((a) => a.status === 'Confirmed'), [appointments]);

  const recentActivities = useMemo<RecentActivityItem[]>(
    () =>
      buildRecentActivityItems({
        userRecords,
        inquiries,
        appointments,
        transactions,
        paymentSchedules,
        properties,
        interiors,
        approvals: approvalHistory,
        documentRequests,
        quotations,
        actorRole: activityActorFilter,
        actorDirectory,
      }),
    [
      actorDirectory,
      activityActorFilter,
      appointments,
      approvalHistory,
      documentRequests,
      quotations,
      inquiries,
      interiors,
      paymentSchedules,
      properties,
      transactions,
      userRecords,
    ]
  );

  const balances = useMemo(() => outstandingBalances(accountBalances), [accountBalances]);
  const viewedCustomer = useMemo(() => clients.find((c) => c.id === viewedCustomerId) ?? null, [clients, viewedCustomerId]);
  const viewedOverview = useMemo(
    () =>
      viewedCustomerId
        ? customerOverview(viewedCustomerId, { appointments, inquiries, transactions, balances: accountBalances, documents: documentRequests, quotations })
        : null,
    [viewedCustomerId, appointments, inquiries, transactions, accountBalances, documentRequests, quotations]
  );
  const [balancePeriod, setBalancePeriod] = useState<BalancePeriod>('all');
  const [balanceSort, setBalanceSort] = useState<BalanceSort>('due-desc');
  // Balance docs carry only the uid. Demo customers are left out of `clients`, so the name a
  // schedule or transaction froze for that uid is the fallback.
  const customerNameById = useMemo(() => {
    const names = new Map<string, string>();
    [...transactions, ...paymentSchedules].forEach((record) => {
      if (record.customerName) names.set(record.customerId, record.customerName);
    });
    clients.forEach((client) => names.set(client.id, client.name));
    return names;
  }, [clients, paymentSchedules, transactions]);
  const viewedBalances = useMemo(
    () =>
      balanceView(balances.owing, {
        period: balancePeriod,
        sort: balanceSort,
        nameOf: (id) => customerNameById.get(id) ?? 'Customer',
      }),
    [balances.owing, balancePeriod, balanceSort, customerNameById]
  );
  // `transactions` is already newest first.
  const recentTransactions = useMemo(() => transactions.slice(0, 5), [transactions]);

  // Q69: one in-flight slot covering both the interior decisions and the staff-account request.
  const { isPending, guard } = useGuardedWrite();
  // Work-mail forwarding for the staff list: one /api/staff-mail call per list, only on that page.
  const { statuses: mailStatuses, refresh: refreshMailStatuses } = useStaffMailStatuses(
    currentPage === 'create-staff' ? staff.map((s) => s.id) : []
  );

  const createStaffAccount = async () => {
    if (!canMutateAccounts) {
      setAccountActionError('Read-only mode: sign in with Firebase credentials to manage accounts.');
      return;
    }
    if (!staffForm.name || !staffForm.email || !staffForm.forwardTo) {
      setAccountActionError('Enter the staff name, work email and personal email.');
      return;
    }
    // QA #4: the form holds only the part before the @; every staff address is @philview.org.
    // /api/approve-pending deliberately does not enforce the domain (see src/lib/staffEmail.ts).
    const staffEmail = buildStaffEmail(staffForm.email);
    if (!staffEmail.ok) {
      setAccountActionError(staffEmail.error);
      return;
    }
    const email = staffEmail.email;
    // Where the new @philview.org address forwards; set up by the server when the account is made.
    const forwardTo = validateForwardTo(staffForm.forwardTo);
    if (!forwardTo.ok) {
      setAccountActionError(forwardTo.error);
      return;
    }
    setAccountActionError(null);
    const name = staffForm.name.trim();
    const role = staffForm.role;
    let failureMessage = 'Could not create the staff account. Please try again.';
    await guard(STAFF_ACCOUNT_KEY, {
      // Created directly, no Owner approval (Bench, 2026-10-18; the thesis scope gives the Director
      // "creation of operational staff accounts"). Same server path as the Owner's New Director form.
      write: async () => {
        const idToken = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/staff-accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ action: 'create-staff', name, email, role, forwardTo: forwardTo.email }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          staffCredentials?: unknown;
          mailForward?: MailForwardState;
          credentialsMail?: unknown;
        };
        const credentials = res.ok && data.ok ? readStaffCredentials(data.staffCredentials) : null;
        if (!credentials) {
          if (typeof data.error === 'string' && data.error) failureMessage = data.error;
          throw new Error(failureMessage);
        }
        setStaffForm({ name: '', email: '', forwardTo: '', role: 'broker' });
        // The one time this password exists outside Firebase Auth: shown now, or never.
        setStaffCredentials(credentials);
        setCredentialsMail(readCredentialsMail(data.credentialsMail));
        toast.success(`${role[0].toUpperCase()}${role.slice(1)} account created for ${name} (${email}).`, {
          description:
            data.mailForward === 'active'
              ? `Mail to ${email} forwards to their personal inbox.`
              : data.mailForward === 'awaiting-confirmation'
                ? 'Cloudflare emailed their personal inbox a confirmation link; work mail forwards once they click it.'
                : 'Work mail forwarding was not set up. Use "Set up forwarding" in the list.',
        });
        refreshMailStatuses();
      },
      rollback: () => setAccountActionError(failureMessage),
      errorMessage: () => failureMessage,
    });
  };

  // QA 2026-10-18: a request still waiting for the Owner (sent before accounts were created
  // directly) can be withdrawn. Recorded as rejected with the reason, so the Owner's Approvals page
  // drops it and the history says why; the rules already let a Director write exactly these fields.
  const cancelStaffAccountRequest = (req: PendingApproval) =>
    guard(req.id, {
      write: async () => {
        await withdrawPendingApproval(
          req.id,
          { id: currentUser.id, name: currentUser.name },
          'Cancelled by the Director'
        );
        toast.success('Request cancelled.');
      },
      errorMessage: 'Could not cancel that request. Please try again.',
    });

  const toggleArchiveStaff = async (id: string, archived: boolean) => {
    if (!canMutateAccounts) {
      setAccountActionError('Read-only mode: sign in with Firebase credentials to manage accounts.');
      return;
    }
    setAccountActionError(null);
    const willBeArchived = !archived;
    setStaff((prev) => prev.map((s) => (s.id === id ? { ...s, archived: willBeArchived } : s)));
    try {
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'users', id), {
        archived: willBeArchived,
        updatedAt: now,
        archivedAt: willBeArchived ? now : null,
        restoredAt: !willBeArchived ? now : null,
      });
      // An archived account's work address stops forwarding; restoring resumes it. Best-effort.
      setStaffMailEnabled(id, !willBeArchived);
      // Archived = disabled in Firebase Auth too, so no client can sign the account in.
      if (!(await syncArchivedSignIn(id))) {
        setAccountActionError('Saved, but sign-in could not be updated to match yet. Toggle it again to retry.');
      }
      // B84: restore only — see the matching comment in CompanyOwnerDashboard.toggleArchiveDirector.
      // The archive notice was undeliverable by construction and unreadable even if delivered.
      if (!willBeArchived) {
        await createNotification({
          uid: id,
          type: 'account',
          title: 'Account Restored',
          message: 'Your account has been restored. You may log in again.',
        });
      }
    } catch (error) {
      console.error('Failed to toggle archive', error);
      setStaff((prev) => prev.map((s) => (s.id === id ? { ...s, archived } : s)));
      setAccountActionError('Could not update archive status. Please try again.');
    }
  };

  const deleteStaffAccountPermanently = async (id: string, password: string) => {
    if (!canMutateAccounts) {
      setAccountActionError('Read-only mode: sign in with Firebase credentials to manage accounts.');
      return;
    }
    setDeletingStaffId(id);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        toast.error('Not authenticated.');
        return;
      }
      const res = await fetch('/api/delete-staff-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken, targetUid: id, password }),
      });
      if (!res.ok) throw new Error('API error');
      setStaff((prev) => prev.filter((s) => s.id !== id));
      toast.success('Account permanently deleted.');
    } catch (error) {
      console.error('Failed to delete staff account', error);
      toast.error('Could not delete account. Please try again.');
    } finally {
      setDeletingStaffId(null);
    }
  };

  // A clicked "New Interior Request" notice opens that request's review card (notificationFocus.ts).
  // Old APKs send no relatedId, so most notices open the list only; an unknown id opens nothing.
  useEffect(() => {
    if (currentPage !== 'interior-approvals') return;
    const id = takeNotificationFocus('interior_request');
    if (id) setSelectedInteriorId(id);
  }, [currentPage]);

  // The review card reads the LIVE row from the interiors listener (QA #14), so a decision -- this
  // tab's optimistic one, or another tab's -- takes the Approve/Reject buttons away at once.
  const selectedInterior = useMemo(
    () => (selectedInteriorId ? interiors.find((r) => r.id === selectedInteriorId) ?? null : null),
    [interiors, selectedInteriorId]
  );

  const respondToInterior = async (req: InteriorRequest, status: 'Approved' | 'Rejected') => {
    const recorded = await guard(req.id, {
      optimistic: () => setInteriors((prev) => prev.map((r) => (r.id === req.id ? { ...r, status } : r))),
      rollback: () => setInteriors((prev) => prev.map((r) => (r.id === req.id ? { ...r, status: req.status } : r))),
      write: () =>
        respondToInteriorRequest(req.id, status, {
          staffNote: interiorStaffNotes[req.id],
          respondedBy: currentUser.id,
          respondedByName: currentUser.name,
          notifyUid: req.userId ?? '',
          propertyName: req.propertyName,
        }),
      errorMessage: 'Could not record that decision. Please try again.',
    });
    // undefined: the write failed (the guard has already toasted and rolled back) or another
    // decision was still in flight. Either way the card stays open.
    if (recorded === undefined) return;
    setSelectedInteriorId(null);
    const label = status === 'Approved' ? 'approved' : 'rejected';
    if (recorded) {
      toast.success(`Interior design ${label}.`, { description: `${req.clientName} has been notified.` });
    } else {
      // interiors.ts found it already in that state and sent nothing -- say so rather than imply
      // a second notification went out.
      toast.info(`This design was already ${label}.`, { description: 'No new notification was sent.' });
    }
  };

  // Respondent feedback 2026-10-27 (item 10): amounts follow the header's eye switch, hidden by default.
  const formatPeso = useMoneyFormatter();
  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    if (ref.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  /**
   * Derived from records this component already streams -- no extra `onSnapshot`. A Director's
   * dashboard is about THROUGHPUT (what is waiting on them) rather than money, which is the
   * accountant's surface.
   */
  const analytics = useMemo(
    () => ({
      approvalsByStatus: countBy(pendingApprovals, (a) => a.status, { order: STATUS_ORDER.approval }),
      interiorsByStatus: countBy(interiors, (i) => i.status, { order: STATUS_ORDER.interior }),
      appointmentsByStatus: countBy(appointments, (a) => a.status, {
        order: STATUS_ORDER.appointment,
      }),
      inquiriesByStatus: countBy(inquiries, (i) => i.status, { order: STATUS_ORDER.inquiry }),
      propertiesByStatus: countBy(properties, (p) => p.status, { order: STATUS_ORDER.property }),
      staffSplit: splitBy(staff, (u) => u.archived === true, {
        whenTrue: 'Archived',
        whenFalse: 'Active',
      }),
      appointmentsTrend: monthlyTrend(appointments, (a) => a.createdAt ?? a.date),
    }),
    [pendingApprovals, interiors, appointments, inquiries, properties, staff]
  );

  if (currentPage === 'management') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Director"
          title="Director Management"
          description="Review activities across broker, accountant, marketing, and customers."
        />

        {/* QA #12: "Active" counts only accounts that are not archived; the archived share or
            the total sits on the sub-line, so nothing the old number showed is lost. */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <Card>
            <CardHeader>
              <CardTitle>Staff Accounts</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="figure text-2xl font-bold">{staffTally.active}</div>
              <p className="text-sm text-muted-foreground">
                Active broker, accountant and marketing · <span className="figure">{staffTally.archived}</span> archived
              </p>
            </CardContent>
          </Card>
          {/* Mock defense 2026-10-21 (M4): total and active customers are separate figures. */}
          <Card>
            <CardHeader>
              <CardTitle>Total Customers</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="figure text-2xl font-bold">{customerTally.total}</div>
              <p className="text-sm text-muted-foreground">Every customer account, active and archived</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Active Customers</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="figure text-2xl font-bold">{customerTally.active}</div>
              <p className="text-sm text-muted-foreground">
                Not archived · <span className="figure">{customerTally.archived}</span> archived
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Open Items</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="figure text-2xl font-bold">{overview.newInquiries + overview.pendingAppointments}</div>
              <p className="text-sm text-muted-foreground mb-3">New inquiries + pending appointments</p>
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Bell className="h-4 w-4" /> New inquiries: {overview.newInquiries}
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Bell className="h-4 w-4" /> Pending appointments: {overview.pendingAppointments}
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Bell className="h-4 w-4" /> Confirmed appointments: {overview.confirmedAppointments}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {usersLoadError ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Management sync issue</AlertTitle>
            <AlertDescription>{usersLoadError}</AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Recent Activities</CardTitle>
              <p className="text-sm text-muted-foreground">
                Live updates from accounts, inquiries, appointments, approvals, financial records, properties, and interior approvals.
                Each names who acted wherever the record stores it.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={activityActorFilter}
                onValueChange={(value) => setActivityActorFilter(value as ActivityActorFilter)}
              >
                <SelectTrigger aria-label="Filter activities by who acted" className="w-full sm:w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTIVITY_ACTOR_FILTERS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {recentActivities.length === 0 ? (
              activityActorFilter === 'all' ? (
                <DashboardEmptyState
                  title="No synced activity yet"
                  description="New updates across the website will appear here automatically."
                  icon={Activity}
                />
              ) : (
                <EmptyState
                  icon={SearchX}
                  title="No recorded actions by this role yet."
                  hint="Only records that store who acted can be attributed; replies and confirmations do not yet."
                />
              )
            ) : (
              // Mock defense 2026-10-21: the whole feed, paged, instead of the newest 12.
              <PagedList
                items={recentActivities}
                label="recent activities"
                className="space-y-4"
                renderItem={(item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 rounded-surface border border-border/70 bg-card px-4 py-4 shadow-sm sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center border text-primary-ink">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-foreground">{item.title}</p>
                            <ActivityBadge item={item} />
                          </div>
                          <p className="text-sm text-muted-foreground">{item.description}</p>
                          {item.actor ? (
                            <p className="text-sm text-foreground">{describeActivityActor(item.actor)}</p>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                            <span>{item.source}</span>
                            <span className="figure">{formatDateTime(item.timestamp)}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (currentPage === 'appointments') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Director"
          title="Appointments Overview"
          description="Every appointment booked across the company, with its current status."
        />
        <Card>
          <CardHeader>
            <CardTitle>All Appointments</CardTitle>
          </CardHeader>
          <CardContent>
            {/* Team QA 2026-10-27 (QC-3): search, filters and pages. */}
            <SearchablePagedList
              items={appointments}
              label="appointments"
              searchPlaceholder="Search customer, property, type or notes..."
              getSearchText={(appt) => [appt.clientName, appt.propertyName, appt.type, appt.notes].filter(Boolean).join(' ')}
              filters={[
                { label: 'statuses', options: ['Pending', 'Confirmed', 'Completed', 'Cancelled'], get: (appt) => appt.status },
                { label: 'teams', options: ['broker', 'accountant', 'marketing'], get: (appt) => appt.department ?? 'broker' },
              ]}
              renderItem={(appt) => (
                <div key={appt.id} className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b pb-3">
                  <div>
                    <p className="font-semibold">{appt.clientName} - {appt.propertyName}</p>
                    <p className="text-sm text-muted-foreground"><span className="figure">{formatDate(appt.date)}</span> at {formatAppointmentTime(appt.time)} - {appt.type}</p>
                    {appt.notes ? <p className="text-sm text-muted-foreground">Notes: {appt.notes}</p> : null}
                    <RecordDates record={appt} />
                  </div>
                  <DomainStatus domain="appointment" status={appt.status} />
                </div>
              )}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (currentPage === 'properties') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Director"
          title="Property Management"
          description="Property records with their listing status and price."
        />
        <PropertySummary properties={properties} />
        <Card>
          <CardHeader>
            <CardTitle>Property Records</CardTitle>
          </CardHeader>
          <CardContent>
            {/* Team QA 2026-10-27 (QC-4): search, filters and pages. */}
            <SearchablePagedList
              items={properties}
              label="properties"
              searchPlaceholder="Search name, location or type..."
              getSearchText={(property) => [property.name, property.location, property.type].join(' ')}
              filters={[
                { label: 'statuses', options: ['Available', 'Reserved', 'Sold'], get: (property) => property.status },
                {
                  label: 'types',
                  options: Array.from(new Set(properties.map((property) => property.type).filter(Boolean))).sort(),
                  get: (property) => property.type,
                },
              ]}
              renderItem={(property) => (
                <div key={property.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-3">
                  <div>
                    <p className="font-semibold">{property.name}</p>
                    <p className="text-sm text-muted-foreground">{property.location} - {property.type}</p>
                  </div>
                  <div className="text-right">
                    <PropertyStatus status={property.status} />
                    <p className="text-sm text-muted-foreground mt-1">{formatPeso(property.price)}</p>
                  </div>
                </div>
              )}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (currentPage === 'interior-approvals') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Director"
          title="Customized Interior Approvals"
          description="Interior designs customers submit from the mobile app, for approval or rejection."
        />

        {selectedInterior && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Review Request</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p><strong>Customer:</strong> {selectedInterior.clientName}</p>
              <p><strong>Property:</strong> {selectedInterior.propertyName}</p>
              <p className="text-muted-foreground">{selectedInterior.details}</p>
              {selectedInterior.userId && (
                // C32. The doc id is deterministic (`${userId}_${propertyId}`, per
                // DEVELOPER_GUIDE.md's Firestore Data Model section), so the property id is
                // derived from it rather than requiring a schema change to store it
                // as its own field.
                <InteriorLayoutPreview
                  userId={selectedInterior.userId}
                  propertyId={selectedInterior.id.slice(selectedInterior.userId.length + 1)}
                />
              )}
              {selectedInterior.status === 'Pending' ? (
                <>
                  <Textarea
                    placeholder="Optional note to the customer..."
                    value={interiorStaffNotes[selectedInterior.id] ?? selectedInterior.staffNote ?? ''}
                    onChange={(e) =>
                      setInteriorStaffNotes((prev) => ({ ...prev, [selectedInterior.id]: e.target.value }))
                    }
                  />
                  {/* QA #14: offered only while Pending, as Broker (Confirm) and Accountant
                      (Approve) already do -- a decided request has nothing left to decide. */}
                  <div className="flex gap-2">
                    <Button
                      disabled={isPending(selectedInterior.id)}
                      onClick={() => void respondToInterior(selectedInterior, 'Approved')}
                    >
                      <CheckCircle className="h-4 w-4 mr-2" /> Approve
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={isPending(selectedInterior.id)}
                      onClick={() => void respondToInterior(selectedInterior, 'Rejected')}
                    >
                      <XCircle className="h-4 w-4 mr-2" /> Reject
                    </Button>
                    <Button variant="outline" onClick={() => setSelectedInteriorId(null)}>
                      Close
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <DomainStatus domain="interior" status={selectedInterior.status} />
                    {selectedInterior.respondedByName ? (
                      <span className="text-muted-foreground">by {selectedInterior.respondedByName}</span>
                    ) : null}
                    {selectedInterior.respondedAt ? (
                      <span className="figure text-muted-foreground">{formatDateTime(selectedInterior.respondedAt)}</span>
                    ) : null}
                  </div>
                  {selectedInterior.staffNote ? (
                    <p className="text-sm"><strong>Note to the customer:</strong> {selectedInterior.staffNote}</p>
                  ) : null}
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setSelectedInteriorId(null)}>
                      Close
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Requests</CardTitle>
          </CardHeader>
          <CardContent>
            {interiors.length === 0 ? (
              <EmptyState
                icon={Sofa}
                title="No interior customization requests yet."
                hint="Designs customers submit from the mobile app arrive here for review."
              />
            ) : (
            // Team QA 2026-10-27 (QC-5): search, filter and pages.
            <SearchablePagedList
              items={interiors}
              label="interior requests"
              searchPlaceholder="Search customer, property or design..."
              getSearchText={(req) => [req.clientName, req.propertyName, req.details].join(' ')}
              filters={[{ label: 'statuses', options: ['Pending', 'Approved', 'Rejected'], get: (req) => req.status }]}
              renderItem={(req) => (
                <div key={req.id} className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b pb-3">
                  <div>
                    <p className="font-semibold">{req.clientName}</p>
                    <p className="text-sm text-muted-foreground">{req.propertyName}</p>
                    <p className="text-sm text-muted-foreground">{req.details}</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:items-end">
                    <DomainStatus domain="interior" status={req.status} />
                    <Button size="sm" variant="outline" onClick={() => setSelectedInteriorId(req.id)}>
                      Review
                    </Button>
                  </div>
                </div>
              )}
            />
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (currentPage === 'create-staff') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Director"
          title="Staff Accounts"
          description="Create broker, accountant and marketing accounts, and archive or restore existing ones."
        />
        {!canMutateAccounts ? (
          <Notice tone="warning" className="mb-4" icon={<AlertTriangle className="h-4 w-4" />} title="Read-only mode">
            Sign in with Firebase credentials to create and archive accounts.
          </Notice>
        ) : null}
        {usersLoadError ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Account sync issue</AlertTitle>
            <AlertDescription>{usersLoadError}</AlertDescription>
          </Alert>
        ) : null}
        {accountActionError ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Account action not completed</AlertTitle>
            <AlertDescription>{accountActionError}</AlertDescription>
          </Alert>
        ) : null}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Create Staff Account</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="new-staff-name" className="text-sm font-medium block mb-1">Name</label>
                <Input
                  id="new-staff-name"
                  required
                  value={staffForm.name}
                  onChange={(e) => setStaffForm((p) => ({ ...p, name: typePersonName(e.target.value) }))}
                  placeholder="Juan Dela Cruz"
                  autoComplete="off"
                  maxLength={ACCOUNT_TEXT_MAX_LENGTH}
                />
              </div>
              <div>
                <label htmlFor="new-staff-email" className="text-sm font-medium block mb-1">Email</label>
                <StaffEmailInput
                  id="new-staff-email"
                  value={staffForm.email}
                  onChange={(email) => setStaffForm((p) => ({ ...p, email }))}
                  placeholder="juan.delacruz"
                />
              </div>
              <div>
                <label htmlFor="new-staff-forward" className="text-sm font-medium block mb-1">Personal email</label>
                <Input
                  id="new-staff-forward"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={staffForm.forwardTo}
                  onChange={(e) => setStaffForm((p) => ({ ...p, forwardTo: e.target.value }))}
                  placeholder="juan.delacruz@gmail.com"
                  maxLength={ACCOUNT_TEXT_MAX_LENGTH}
                  aria-describedby="new-staff-forward-help"
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Role</label>
                <Select
                  value={staffForm.role}
                  onValueChange={(v) => setStaffForm((p) => ({ ...p, role: v as StaffUser['role'] }))}
                >
                  <SelectTrigger aria-label="Staff role" className="w-full">
                    <SelectValue placeholder="Select role" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="broker">Broker</SelectItem>
                    <SelectItem value="accountant">Accountant</SelectItem>
                    <SelectItem value="marketing">Marketing Coordinator</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {/* No password field: the server generates a temporary one (src/lib/staffAccountServer.ts),
                shows it here once and emails it to the PERSONAL inbox above -- the new @philview.org
                address receives nothing until its forwarding is confirmed. Since 2026-10-18 the
                account is created at once; it used to wait for the Owner's approval. */}
            <p id="new-staff-forward-help" className="text-sm text-muted-foreground">
              The account is created at once with a temporary password, shown to you once and emailed
              to the personal email above with their sign-in details. Mail sent to their
              @philview.org address is forwarded to that same inbox, once they click the
              confirmation link Cloudflare sends there.
            </p>
            <Button
              onClick={() => void createStaffAccount()}
              disabled={!canMutateAccounts || isPending(STAFF_ACCOUNT_KEY)}
            >
              <UserPlus className="h-4 w-4 mr-2" /> Create Account
            </Button>
          </CardContent>
        </Card>

        {myStaffAccountRequests.length > 0 ? (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Earlier Requests</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Team QA 2026-10-27 (QC-6): search, filter and pages. */}
              <SearchablePagedList
                items={myStaffAccountRequests}
                label="requests"
                searchPlaceholder="Search requests..."
                getSearchText={(req) => [req.summary, req.clientName, req.rejectionReason].filter(Boolean).join(' ')}
                filters={[{ label: 'statuses', options: ['pending', 'approved', 'rejected'], get: (req) => req.status }]}
                renderItem={(req) => (
                  <div key={req.id} className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between border-b pb-3 last:border-b-0 last:pb-0">
                    <div>
                      <p className="text-sm font-medium">{req.summary}</p>
                      <p className="text-xs text-muted-foreground">
                        Submitted <span className="figure">{formatDate(req.submittedAt)}</span>
                      </p>
                      {req.status === 'rejected' && req.rejectionReason ? (
                        <p className="text-xs text-destructive mt-1">Reason: {req.rejectionReason}</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <DomainStatus domain="approval" status={req.status} />
                      {req.status === 'pending' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isPending(req.id)}
                          onClick={() => void cancelStaffAccountRequest(req)}
                        >
                          Cancel request
                        </Button>
                      ) : null}
                    </div>
                  </div>
                )}
              />
            </CardContent>
          </Card>
        ) : null}

        <StaffCredentialsDialog
          credentials={staffCredentials}
          credentialsMail={credentialsMail}
          onClose={() => setStaffCredentials(null)}
        />

        <Card>
          <CardHeader>
            <CardTitle>Staff Directory</CardTitle>
          </CardHeader>
          <CardContent>
            {staff.length === 0 ? (
              <DashboardEmptyState
                title="No staff accounts yet"
                description="Create broker, accountant, or marketing accounts to populate this directory."
                icon={Users}
              />
            ) : (
              // Team QA 2026-10-27 (QC-1, QC-6, Bench: "group by role"): sections in rank order, A-Z,
              // archived last, with search, role and status filters and pages.
              <SearchablePagedList
                items={sortStaffByRole(staff)}
                label="staff accounts"
                searchPlaceholder="Search name or email..."
                getSearchText={(member) => [member.name, member.email, member.role].join(' ')}
                filters={[
                  { label: 'roles', options: ['accountant', 'broker', 'marketing'], get: (member) => member.role },
                  { label: 'statuses', options: ['active', 'archived'], get: (member) => (member.archived ? 'archived' : 'active') },
                ]}
                getGroup={(member) => member.role}
                groupTitle={roleSectionTitle}
                renderItem={(member) => (
                  <div key={member.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-3">
                    {/* QA #7: a 128-character unbroken name must wrap, not push the buttons off the row. */}
                    <div className="min-w-0 break-words">
                      <p className="font-semibold">{member.name}</p>
                      <p className="text-sm text-muted-foreground">{member.email}</p>
                      <JoinedDate record={member} />
                      <Badge className="mt-1">{member.role}</Badge>
                      <StaffMailForwardLine
                        uid={member.id}
                        status={mailStatuses[member.id]}
                        canManage={canMutateAccounts && !member.archived}
                        onChanged={refreshMailStatuses}
                      />
                      {member.tempPasswordNote ? (
                        <p className="mt-1 text-xs text-muted-foreground">{member.tempPasswordNote}</p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <DomainStatus
                        domain="account"
                        status={member.archived ? 'archived' : 'active'}
                        label={member.archived ? 'Archived' : 'Active'}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canMutateAccounts}
                        onClick={() => toggleArchiveStaff(member.id, member.archived ?? false)}
                      >
                        {member.archived ? 'Restore' : 'Archive'}
                      </Button>
                      {member.archived ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={!canMutateAccounts || deletingStaffId === member.id}
                            >
                              Delete Permanently
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Permanently delete this account?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will remove {member.name}&apos;s sign-in access and account record.
                                This cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                className={buttonVariants({ variant: 'destructive' })}
                                onClick={() => setConfirmDeleteStaffId(member.id)}
                              >
                                Delete Permanently
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ) : null}
                    </div>
                  </div>
                )}
              />
            )}
          </CardContent>
        </Card>
        {/* QG-10: deleting an account asks for the password first. */}
        <ReauthDialog
          open={confirmDeleteStaffId !== null}
          onOpenChange={(open) => { if (!open) setConfirmDeleteStaffId(null); }}
          description="Enter your password to permanently delete this account."
          keepSession
          onConfirmed={(password) => { if (confirmDeleteStaffId) void deleteStaffAccountPermanently(confirmDeleteStaffId, password); }}
        />
      </div>
    );
  }
  if (currentPage === 'approvals') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Director"
          title="Accountant Activity"
          description="What the accountant has recorded: transactions, payment schedules and new listings. View only."
        />
        <AccountantActivityLog items={pendingApprovals} formatDate={formatDate} />
      </div>
    );
  }

  // Default dashboard overview
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        eyebrow="Director"
        title="Director Dashboard"
        description="Operational overview and controls"
      />

      {/* Mock defense 2026-10-21 (M20, M21): the scope's §7.2 order, top to bottom -- summary tiles
          first, then each section in the order the paper names it, and the graphs last. */}
      <div className="mb-10 stat-strip grid grid-cols-1 rounded-surface border border-border bg-card sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => scrollToSection(inquiriesRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">New Inquiries</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{overview.newInquiries}</p>
            <p className="text-xs text-muted-foreground">Awaiting a reply</p>
          </div>
          <ClipboardCheck className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => scrollToSection(pendingRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Pending Appointments</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{overview.pendingAppointments}</p>
            <p className="text-xs text-muted-foreground">Awaiting confirmation</p>
          </div>
          <Calendar className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => scrollToSection(confirmedRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Confirmed Appointments</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{overview.confirmedAppointments}</p>
            <p className="text-xs text-muted-foreground">Booked and confirmed</p>
          </div>
          <CalendarClock className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        {/* QG-13: the Director watches the same figure as the Owner and the Accountant. */}
        <div className="flex items-center justify-between gap-3 px-6 py-5 text-left">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Overdue Schedules</p>
            <p className={`figure mt-1 text-2xl font-semibold ${overdueScheduleCount > 0 ? 'text-destructive' : 'text-foreground'}`}>{overdueScheduleCount}</p>
            <p className="text-xs text-muted-foreground">Payment schedules with an overdue payment</p>
          </div>
          <CalendarClock className="h-5 w-5 shrink-0 text-muted-foreground" />
        </div>

        <button
          type="button"
          onClick={() => scrollToSection(customersRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Active Customers</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{customerTally.active}</p>
            <p className="text-xs text-muted-foreground">
              Not archived · <span className="figure">{customerTally.archived}</span> archived
            </p>
          </div>
          <Users className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => scrollToSection(customersRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Total Customers</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{customerTally.total}</p>
            <p className="text-xs text-muted-foreground">Active and archived</p>
          </div>
          <Users className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => scrollToSection(propertiesRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Properties</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{properties.length}</p>
            <p className="text-xs text-muted-foreground">All listings</p>
          </div>
          <Building2 className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => scrollToSection(unitsRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Available Units</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{overview.availableUnits}</p>
            <p className="text-xs text-muted-foreground">Ready for sale</p>
          </div>
          <Building2 className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:[&>*:last-child:nth-child(odd)]:col-span-2 [&>div>[data-slot=card]]:h-full">
        <div ref={inquiriesRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Recent Inquiries</CardTitle>
            </CardHeader>
            <CardContent>
              {inquiries.length === 0 ? (
                <EmptyState
                  icon={MessageSquare}
                  title="No inquiries yet."
                  hint="Customer questions routed to your team appear here."
                />
              ) : (
                <ExpandableList
                  items={inquiriesNewFirst}
                  label="inquiries"
                  className="space-y-3"
                  renderItem={(inq) => (
                    <div key={inq.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-medium">{inq.clientName}</p>
                        <p className="text-sm text-muted-foreground">
                          {inq.propertyName}
                          {inq.date ? <span className="figure"> · {inq.date}</span> : null}
                        </p>
                        {/* The message is what tells two inquiries from one customer apart. */}
                        <p className="line-clamp-1 text-sm text-muted-foreground">{inq.message}</p>
                        {timeToResolution(inq) ? <p className="text-xs text-muted-foreground figure">{timeToResolution(inq)}</p> : null}
                      </div>
                      <DomainStatus domain="inquiry" status={inq.status} />
                    </div>
                  )}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div ref={pendingRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Pending Appointments</CardTitle>
            </CardHeader>
            <CardContent>
              {appointments.filter((a) => a.status === 'Pending').length === 0 ? (
                <EmptyState compact icon={CalendarClock} title="No pending appointments." />
              ) : (
                <ExpandableList
                  items={appointments.filter((a) => a.status === 'Pending')}
                  label="pending appointments"
                  className="space-y-3"
                  renderItem={(appt) => (
                    <div key={appt.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{appt.clientName}</p>
                        <p className="text-sm text-muted-foreground"><span className="figure">{formatDate(appt.date)}</span> at {formatAppointmentTime(appt.time)}</p>
                      </div>
                      <DomainStatus domain="appointment" status="Pending" />
                    </div>
                  )}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div ref={confirmedRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Confirmed Appointments</CardTitle>
            </CardHeader>
            <CardContent>
              {confirmedAppointments.length === 0 ? (
                <EmptyState compact icon={CalendarClock} title="No confirmed appointments." />
              ) : (
                <ExpandableList
                  items={confirmedAppointments}
                  label="confirmed appointments"
                  className="space-y-3"
                  renderItem={(appt) => (
                    <div key={appt.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{appt.clientName}</p>
                        <p className="text-sm text-muted-foreground"><span className="figure">{formatDate(appt.date)}</span> at {formatAppointmentTime(appt.time)}</p>
                      </div>
                      <DomainStatus domain="appointment" status="Confirmed" />
                    </div>
                  )}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div ref={customersRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Active Customers</CardTitle>
            </CardHeader>
            <CardContent>
              {/* QA #12: an "Active Customers" list lists active customers; archived ones used to
                  appear here with an Archived mark under a heading that said otherwise. */}
              {activeClients.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title={clients.length === 0 ? 'No customers yet.' : 'No active customers right now.'}
                  hint={
                    clients.length === 0
                      ? 'Customer accounts appear here as people sign up.'
                      : 'Every customer account is archived.'
                  }
                />
              ) : (
                <ExpandableList
                  items={activeClients}
                  label="active customers"
                  className="space-y-3"
                  renderItem={(client) => (
                    <div key={client.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{client.name}</p>
                        <p className="text-sm text-muted-foreground">{client.email}</p>
                        <JoinedDate record={client} />
                      </div>
                      <div className="flex items-center gap-3">
                        <DomainStatus domain="account" status="active" label="Active" />
                        <Button type="button" variant="outline" size="sm" onClick={() => setViewedCustomerId(client.id)}>
                          View
                        </Button>
                      </div>
                    </div>
                  )}
                />
              )}
            </CardContent>
          </Card>
        </div>

        {/* Mock defense 2026-10-21 (M3, M4): every customer, archived ones included, as its own
            section; View opens that customer's records, live and read only. */}
        <Card>
          <CardHeader>
            <CardTitle>All Customers</CardTitle>
          </CardHeader>
          <CardContent>
            {clients.length === 0 ? (
              <EmptyState compact icon={Users} title="No customers yet." />
            ) : (
              <ExpandableList
                items={clients}
                label="customers"
                className="space-y-3"
                renderItem={(client) => (
                  <div key={client.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium">{client.name}</p>
                      <p className="text-sm text-muted-foreground">{client.email}</p>
                      <JoinedDate record={client} />
                    </div>
                    <div className="flex items-center gap-3">
                      <DomainStatus domain="account" status={client.archived ? 'archived' : 'active'} label={client.archived ? 'Archived' : 'Active'} />
                      <Button type="button" variant="outline" size="sm" onClick={() => setViewedCustomerId(client.id)}>
                        View
                      </Button>
                    </div>
                  </div>
                )}
              />
            )}
          </CardContent>
        </Card>
        <CustomerOverviewSheet customer={viewedCustomer} overview={viewedOverview} onClose={() => setViewedCustomerId(null)} />

        {/* §7.2: account balances and recent customer transactions, read-only -- the accountant
            records them, the Director oversees them. */}
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <CardTitle>Account Balances</CardTitle>
            {/* Mock defense 2026-10-21 (M5): filter by when payment is due, and order the list. */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Select value={balancePeriod} onValueChange={(value) => setBalancePeriod(value as BalancePeriod)}>
                <SelectTrigger aria-label="Filter balances by due date" className="w-full sm:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BALANCE_PERIODS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={balanceSort} onValueChange={(value) => setBalanceSort(value as BalanceSort)}>
                <SelectTrigger aria-label="Order balances" className="w-full sm:w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BALANCE_SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Total outstanding</p>
            <p className="figure mb-4 text-2xl font-semibold text-foreground">{formatPeso(balances.total)}</p>
            {viewedBalances.length === 0 ? (
              <EmptyState
                compact
                icon={Wallet}
                title={balances.owing.length === 0 ? 'No customer has an outstanding balance.' : 'No balance is due in that period.'}
              />
            ) : (
              <ExpandableList
                items={viewedBalances}
                label="customers with balances"
                className="space-y-3"
                renderItem={(balance) => (
                  <div key={balance.customerId} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{customerNameById.get(balance.customerId) ?? 'Customer'}</p>
                      {balance.nextPaymentDate ? (
                        <p className="text-sm text-muted-foreground">
                          Next due <span className="figure">{formatDate(balance.nextPaymentDate)}</span>
                        </p>
                      ) : null}
                    </div>
                    <p className="figure shrink-0 text-right font-medium">{formatPeso(balance.totalDue)}</p>
                  </div>
                )}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Customer Transactions</CardTitle>
          </CardHeader>
          <CardContent>
            {recentTransactions.length === 0 ? (
              <EmptyState
                icon={Banknote}
                title="No transactions recorded yet."
                hint="Payments appear here as soon as the accountant records them."
              />
            ) : (
              <ul className="space-y-3">
                {recentTransactions.map((transaction) => (
                  <li key={transaction.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {transaction.customerName || customerNameById.get(transaction.customerId) || 'Customer'}
                      </p>
                      <p className="text-sm capitalize text-muted-foreground">
                        {transaction.type}
                        {transaction.propertyName ? ` · ${transaction.propertyName}` : ''}
                        {' · '}
                        <span className="figure">{formatDate(transaction.processedAt ?? transaction.createdAt)}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <p className="figure text-right font-medium">{formatPeso(Math.abs(transaction.amount))}</p>
                      {transaction.status === 'cancelled' ? (
                        <DomainStatus domain="transaction" status="cancelled" label="Cancelled" />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div ref={unitsRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Available Units</CardTitle>
            </CardHeader>
            <CardContent>
              {availableProperties.length === 0 ? (
                <EmptyState compact icon={Building2} title="No available units right now." />
              ) : (
                <ExpandableList
                  items={availableProperties}
                  label="available units"
                  className="space-y-3"
                  renderItem={(property) => (
                    <div key={property.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{property.name}</p>
                        <p className="text-sm text-muted-foreground">{property.location}</p>
                      </div>
                      <PropertyStatus status="Available" />
                    </div>
                  )}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div ref={propertiesRef} className="scroll-mt-24 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Property Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <PropertySummary properties={properties} className="grid grid-cols-2 gap-3 sm:grid-cols-4" />
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-10 space-y-4">
        <h2 className="font-display text-xl font-semibold text-foreground">Analytics</h2>
        <AnalyticsSection>
          <CategoryBars
            title="Accountant activity by status"
            points={analytics.approvalsByStatus}
            emptyNote="The accountant has not recorded anything yet."
          />
          <CategoryBars
            title="Interior requests by status"
            points={analytics.interiorsByStatus}
            emptyNote="No customer has submitted an interior design yet."
          />
          <CategoryBars
            title="Appointments by status"
            points={analytics.appointmentsByStatus}
            emptyNote="No appointments booked yet."
          />
          <CategoryBars
            title="Inquiries by status"
            points={analytics.inquiriesByStatus}
            emptyNote="No inquiries received yet."
          />
          <CategoryBars
            title="Properties by status"
            points={analytics.propertiesByStatus}
            statusHue={propertyStatusHue}
            emptyNote="No properties listed yet."
          />
          {/* QA #11: the staff count the removed Summary card carried, now split by status. */}
          <CategoryBars
            title="Staff, active vs archived"
            points={analytics.staffSplit}
            emptyNote="No staff accounts yet."
          />
          <TrendLine title="Appointments per month" points={analytics.appointmentsTrend} />
        </AnalyticsSection>
      </div>
    </div>
  );
}


