'use client';
import { ReauthDialog } from '../ReauthDialog';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { ActivityBadge } from '../ActivityBadge';
import { Input } from '../ui/input';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { DashboardEmptyState } from '../ui/dashboard-empty-state';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/dialog';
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
import { Button, buttonVariants } from '../ui/button';
import { Textarea } from '../ui/textarea';
import { Users, Building2, UserPlus, AlertTriangle, Banknote, Activity, ShieldCheck, Briefcase, ClipboardCheck, CalendarClock } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { PageHeader } from '../PageHeader';
import { PropertyStatus } from '../PropertyStatus';
import { DomainStatus } from '../DomainStatus';
import { formatAppointmentTime, type AppointmentRecord } from '@/lib/appointments';
import { newestFirst } from '@/lib/newestFirst';
import { typePersonName } from '@/lib/personName';
import { PropertySummary } from '../PropertySummary';
import { JoinedDate } from '../JoinedDate';
import type { InquiryRecord } from '@/lib/inquiries';
import { useMoneyFormatter } from '@/lib/moneyVisibility';
import { formatDate, formatDateTime } from '@/lib/dateFormat';
import {
  buildRecentActivityItems,
  ACTIVITY_ACTOR_FILTERS,
  type ActivityActorFilter,
  computeActiveInactiveSummary,
  tallyAccounts,
  mapInquiryRecord,
  mapAppointmentRecord,
  mapPropertyRecordWithTimestamps,
  coerceDate,
  parseDateOnly,
  type RecentActivityItem,
  type DashboardUserRecord,
  type PropertyRecordWithTimestamps,
  type InteriorRequest,
} from '@/lib/recentActivity';
import { AnalyticsSection, CategoryBars, TrendLine, CurrencyTrend } from '@/components/DashboardCharts';
import { countBy, monthlyTrend, monthlyTotal, splitBy, STATUS_ORDER } from '@/lib/dashboardAnalytics';
import { propertyStatusHue } from '@/lib/statusColors';
import { collection, onSnapshot, doc, updateDoc, query, where } from 'firebase/firestore';
import { db, auth } from '@/lib/firebaseClient';
import { createNotification } from '@/lib/notifications';
import { ACCOUNT_TEXT_MAX_LENGTH } from '@/lib/accountFieldLimits';
import { ExpandableList } from '../ExpandableList';
import { PagedList } from '../PagedList';
import { sortStaffByRole } from '@/lib/listFilter';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { buildStaffEmail } from '@/lib/staffEmail';
import { StaffEmailInput } from '../StaffEmailInput';
import { StaffMailForwardLine } from '../StaffMailForwardLine';
import { describeTempPassword } from '@/lib/tempPassword';
import { validateForwardTo, type MailForwardState } from '@/lib/staffMailForward';
import { type CredentialsMail, readCredentialsMail } from '@/lib/staffWelcomeEmail';
import { StaffCredentialsDialog } from '../StaffCredentialsDialog';
import { setStaffMailEnabled, useStaffMailStatuses } from '@/lib/staffMailClient';
import { syncArchivedSignIn } from '@/lib/accountsClient';
import { useGuardedWrite } from '@/lib/useGuardedWrite';

/** `useGuardedWrite` keys on a row id; the director form is a single surface, so it gets a constant. */
const DIRECTOR_ACCOUNT_KEY = 'director-account';
import {
  DIRECTOR_CREATE_FALLBACK_ERROR,
  readStaffCredentials,
  type StaffCredentials,
} from '@/lib/staffAccounts';
import { toast } from 'sonner';
import type { PendingApproval } from '@/types/pendingApproval';
import { ACCOUNTANT_ACTIVITY_TYPES } from '@/lib/approvalScope';
import { subscribeToApprovalHistory } from '@/lib/pendingApprovals';
import { AccountantActivityLog } from '../AccountantActivityLog';
import { Notice } from '@/components/Notice';
import { isScheduleOverdue } from '@/lib/scheduleOverdue';
import {
  mapAccountBalanceDoc,
  mapFinancialTransactionDoc,
  mapPaymentScheduleDoc,
  type AccountBalanceRecord,
  type FinancialTransactionRecord,
  type PaymentScheduleRecord,
} from '@/lib/financial';

interface CompanyOwnerDashboardProps {
  currentPage: string;
}

type RoleCounts = {
  owners: number;
  directors: number;
  brokers: number;
  accountants: number;
  marketing: number;
  clients: number;
};

type DirectorUser = {
  id: string;
  name: string;
  email: string;
  archived?: boolean;
  /** Set while the account still has its temporary password (src/lib/tempPassword.ts). */
  tempPasswordNote?: string | null;
  /** For "Joined <date>" in the lists (mock defense 2026-10-21, M13). */
  createdAt?: unknown;
  joinDate?: unknown;
};

type BasicUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  archived?: boolean;
  createdAt?: unknown;
  joinDate?: unknown;
};

export function CompanyOwnerDashboard({ currentPage }: CompanyOwnerDashboardProps) {
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [properties, setProperties] = useState<PropertyRecordWithTimestamps[]>([]);
  const [roleCounts, setRoleCounts] = useState<RoleCounts>({
    owners: 0,
    directors: 0,
    brokers: 0,
    accountants: 0,
    marketing: 0,
    clients: 0,
  });
  const [directors, setDirectors] = useState<DirectorUser[]>([]);
  const [deletingDirectorId, setDeletingDirectorId] = useState<string | null>(null);
  const [confirmDeleteDirectorId, setConfirmDeleteDirectorId] = useState<string | null>(null);
  const [staffAccounts, setStaffAccounts] = useState<BasicUser[]>([]);
  const [customers, setCustomers] = useState<BasicUser[]>([]);
  const [financialTransactions, setFinancialTransactions] = useState<FinancialTransactionRecord[]>([]);
  const [accountBalances, setAccountBalances] = useState<AccountBalanceRecord[]>([]);
  const [paymentSchedules, setPaymentSchedules] = useState<PaymentScheduleRecord[]>([]);
  const [userRecords, setUserRecords] = useState<DashboardUserRecord[]>([]);
  // Every account, demo staff included: who an activity's actor uid is (see `actorDirectory`).
  const [actorDirectory, setActorDirectory] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [activityActorFilter, setActivityActorFilter] = useState<ActivityActorFilter>('all');
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [interiors, setInteriors] = useState<InteriorRequest[]>([]);
  const [directorForm, setDirectorForm] = useState({ name: '', email: '', forwardTo: '' });
  const canMutateAccounts = true;
  const [accountActionError, setAccountActionError] = useState<string | null>(null);
  const [usersLoadError, setUsersLoadError] = useState<string | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isActingOnApproval, setIsActingOnApproval] = useState(false);
  // QA #4 review: the new staff account's sign-in details, held only while the dialog is open.
  const [staffCredentials, setStaffCredentials] = useState<StaffCredentials | null>(null);
  // Whether the approval also emailed them to the new staff member's personal inbox.
  const [credentialsMail, setCredentialsMail] = useState<CredentialsMail | null>(null);

  const directorsRef = useRef<HTMLDivElement | null>(null);
  const staffRef = useRef<HTMLDivElement | null>(null);
  const customersRef = useRef<HTMLDivElement | null>(null);
  const unitsRef = useRef<HTMLDivElement | null>(null);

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
        console.error('Failed to subscribe to appointments', error);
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
        console.error('Failed to subscribe to properties', error);
        setProperties([]);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'inquiries'),
      (snap) => {
        setInquiries(newestFirst(snap.docs.map(mapInquiryRecord)));
      },
      (error) => {
        console.error('Failed to subscribe to inquiries', error);
        setInquiries([]);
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
          };
        });
        setInteriors(newestFirst(loaded));
      },
      (error) => {
        console.error('Failed to subscribe to interior requests', error);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        let owners = 0;
        let directorsCount = 0;
        let brokers = 0;
        let accountants = 0;
        let marketing = 0;
        let clients = 0;
        const directorList: DirectorUser[] = [];
        const staffList: BasicUser[] = [];
        const customerList: BasicUser[] = [];
        const allUsers: DashboardUserRecord[] = [];
        const directory: Array<{ id: string; name: string; role: string }> = [];
        snap.forEach((d) => {
          const data = d.data({ serverTimestamps: 'estimate' }) as {
            role?: string;
            name?: string;
            email?: string;
            archived?: boolean;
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
          switch (data.role) {
            case 'owner':
              owners += 1;
              break;
            case 'director':
              directorsCount += 1;
              directorList.push({
                id: d.id,
                name: data.name ?? 'Director',
                email: data.email ?? '',
                archived: data.archived ?? false,
                createdAt: data.createdAt,
                joinDate: data.joinDate,
                tempPasswordNote: describeTempPassword(data, Date.now()),
              });
              break;
            case 'broker':
              brokers += 1;
              staffList.push({
                id: d.id,
                name: data.name ?? 'Broker',
                email: data.email ?? '',
                role: 'broker',
                archived: data.archived ?? false,
                createdAt: data.createdAt,
                joinDate: data.joinDate,
              });
              break;
            case 'accountant':
              accountants += 1;
              staffList.push({
                id: d.id,
                name: data.name ?? 'Accountant',
                email: data.email ?? '',
                role: 'accountant',
                archived: data.archived ?? false,
                createdAt: data.createdAt,
                joinDate: data.joinDate,
              });
              break;
            case 'marketing':
              marketing += 1;
              staffList.push({
                id: d.id,
                name: data.name ?? 'Marketing Coordinator',
                email: data.email ?? '',
                role: 'marketing',
                archived: data.archived ?? false,
                createdAt: data.createdAt,
                joinDate: data.joinDate,
              });
              break;
            case 'client':
              clients += 1;
              customerList.push({
                id: d.id,
                name: data.name ?? 'Customer',
                email: data.email ?? '',
                role: 'client',
                archived: data.archived ?? false,
                createdAt: data.createdAt,
                joinDate: data.joinDate,
              });
              break;
            default:
              break;
          }
        });
        setUsersLoadError(null);
        setRoleCounts({ owners, directors: directorsCount, brokers, accountants, marketing, clients });
        setDirectors(newestFirst(directorList));
        setStaffAccounts(staffList);
        setCustomers(newestFirst(customerList));
        setActorDirectory(directory);
        setUserRecords(newestFirst(allUsers));
      },
      (error) => {
        console.error('Failed to subscribe to users', error);
        setUsersLoadError('Could not load account records in real time.');
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'transactions'), (snap) => {
      setFinancialTransactions(newestFirst(snap.docs.map(mapFinancialTransactionDoc)));
    }, (error) => {
      console.error('Failed to subscribe to transactions', error);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'accountBalances'), (snap) => {
      setAccountBalances(snap.docs.map(mapAccountBalanceDoc));
    }, (error) => {
      console.error('Failed to subscribe to accountBalances', error);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'paymentSchedules'), (snap) => {
      setPaymentSchedules(snap.docs.map(mapPaymentScheduleDoc));
    }, (error) => {
      console.error('Failed to subscribe to paymentSchedules', error);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    // Every request, any status (2026-10-21): accountant activity is shown view only, and only an
    // older staff account request still waits for the Owner's decision.
    return subscribeToApprovalHistory((items) => {
      items.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      setPendingApprovals(items);
    });
  }, []);

  const availableProperties = useMemo(
    () => properties.filter((p) => p.status === 'Available'),
    [properties]
  );

  /**
   * QA #3: the only two money figures the owner cannot read off a chart. "Collected" is the
   * payments-per-month chart; these are a balance and a count, so they live in the KPI strip.
   */
  const financialSummary = useMemo(() => {
    const totalOutstanding = accountBalances.reduce((sum, b) => sum + (b.totalDue ?? 0), 0);
    const overdueCount = paymentSchedules.filter((s) => isScheduleOverdue(s)).length;
    return { totalOutstanding, overdueCount };
  }, [accountBalances, paymentSchedules]);

  const activeInactiveSummary = useMemo(
    () => computeActiveInactiveSummary(roleCounts, userRecords),
    [roleCounts, userRecords]
  );

  const directorTally = useMemo(() => tallyAccounts(directors), [directors]);
  const customerTally = useMemo(() => tallyAccounts(customers), [customers]);

  const recentActivities = useMemo<RecentActivityItem[]>(
    () =>
      buildRecentActivityItems({
        userRecords,
        inquiries,
        appointments,
        transactions: financialTransactions,
        paymentSchedules,
        properties,
        interiors,
        actorRole: activityActorFilter,
        actorDirectory,
      }),
    [actorDirectory, activityActorFilter, appointments, inquiries, interiors, paymentSchedules, properties, financialTransactions, userRecords]
  );

  /**
   * Analytics for the owner's overview. Derived from records ALREADY streamed by this component --
   * deliberately no extra `onSnapshot`, since listener count is a standing concern here.
   */
  const analytics = useMemo(
    () => ({
      propertiesByStatus: countBy(properties, (p) => p.status, { order: STATUS_ORDER.property }),
      accountsSplit: splitBy(userRecords, (u) => u.archived === true, {
        whenTrue: 'Archived',
        whenFalse: 'Active',
      }),
      inquiriesTrend: monthlyTrend(inquiries, (i) => i.createdAt ?? i.date),
      appointmentsByStatus: countBy(appointments, (a) => a.status, {
        order: STATUS_ORDER.appointment,
      }),
      appointmentsTrend: monthlyTrend(appointments, (a) => a.createdAt ?? a.date),
      revenueTrend: monthlyTotal(
        financialTransactions,
        (t) => t.createdAt ?? t.processedAt,
        (t) => (t.type === 'payment' ? Number(t.amount) : 0)
      ),
      approvalsByStatus: countBy(pendingApprovals.filter((a) => ACCOUNTANT_ACTIVITY_TYPES.includes(a.type)), (a) => a.status, {
        order: STATUS_ORDER.approval,
      }),
    }),
    [properties, userRecords, inquiries, appointments, financialTransactions, pendingApprovals]
  );

  // Q69: a double-click here created TWO Firebase Auth users for one person, each with its own
  // users/{uid} doc -- the most expensive of the ~10 unguarded write buttons to undo.
  const { isPending, guard } = useGuardedWrite();
  // Work-mail forwarding for the director list: one /api/staff-mail call per list, only on that page.
  const { statuses: mailStatuses, refresh: refreshMailStatuses } = useStaffMailStatuses(
    currentPage === 'directors' ? directors.map((d) => d.id) : []
  );

  const createDirector = async () => {
    if (!canMutateAccounts) {
      setAccountActionError('Read-only mode: sign in with Firebase credentials to manage accounts.');
      return;
    }
    if (!directorForm.name || !directorForm.email || !directorForm.forwardTo) {
      setAccountActionError('Enter the director name, work email and personal email.');
      return;
    }
    // QA #4: the form holds only the part before the @; every director address is @philview.org.
    const staffEmail = buildStaffEmail(directorForm.email);
    if (!staffEmail.ok) {
      setAccountActionError(staffEmail.error);
      return;
    }
    // The personal inbox the new @philview.org address forwards to, and where the sign-in details go.
    const forwardTo = validateForwardTo(directorForm.forwardTo);
    if (!forwardTo.ok) {
      setAccountActionError(forwardTo.error);
      return;
    }
    setAccountActionError(null);
    // QA #8: read before the write, because a success clears the form and the confirmation still
    // has to name who was created.
    const name = directorForm.name.trim();
    const email = staffEmail.email;
    let failureMessage = DIRECTOR_CREATE_FALLBACK_ERROR;
    await guard(DIRECTOR_ACCOUNT_KEY, {
      write: async () => {
        // 2026-10-01: no password is typed. The server creates the account with a generated
        // temporary password (src/lib/staffAccountServer.ts), emails it to the personal inbox, and
        // the director must replace it at first sign-in. It used to run here, in the browser, on a
        // second Firebase app with a password the Owner chose.
        const idToken = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/staff-accounts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ action: 'create-director', name, email, forwardTo: forwardTo.email }),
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
        setDirectorForm({ name: '', email: '', forwardTo: '' });
        // The one time this password exists outside Firebase Auth: shown now, or never.
        setStaffCredentials(credentials);
        setCredentialsMail(readCredentialsMail(data.credentialsMail));
        toast.success(`Director account created for ${name} (${email}).`, {
          description:
            data.mailForward === 'active'
              ? `Mail to ${email} forwards to their personal inbox.`
              : data.mailForward === 'awaiting-confirmation'
                ? 'Cloudflare emailed their personal inbox a confirmation link; work mail forwards once they click it.'
                : 'Work mail forwarding was not set up. Use "Set up forwarding" in the list.',
        });
        refreshMailStatuses();
      },
      // Restores the form's own inline error, which the try/catch used to set.
      rollback: () => setAccountActionError(failureMessage),
      errorMessage: () => failureMessage,
    });
  };

  const toggleArchiveDirector = async (id: string, archived: boolean) => {
    if (!canMutateAccounts) {
      setAccountActionError('Read-only mode: sign in with Firebase credentials to manage accounts.');
      return;
    }
    setAccountActionError(null);
    const willBeArchived = !archived;
    setDirectors((prev) => prev.map((d) => (d.id === id ? { ...d, archived: willBeArchived } : d)));
    try {
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'users', id), {
        archived: willBeArchived,
        updatedAt: now,
        archivedAt: willBeArchived ? now : null,
        restoredAt: !willBeArchived ? now : null,
      });
      // An archived director's work address stops forwarding; restoring resumes it. Best-effort.
      setStaffMailEnabled(id, !willBeArchived);
      // Archived = disabled in Firebase Auth too, so no client can sign the account in.
      if (!(await syncArchivedSignIn(id))) {
        setAccountActionError('Saved, but sign-in could not be updated to match yet. Toggle it again to retry.');
      }
      // B84: restore only. An "Account Archived" notice was never deliverable — the write above
      // sets archived:true first and /api/notify-role skips archived recipients, so it was silently
      // dropped for everyone since B40 — and even if written, an archived user is signed out and
      // blocked from logging in, so nobody could ever read it. Restore is the half that can be read.
      if (!willBeArchived) {
        await createNotification({
          uid: id,
          type: 'account',
          title: 'Account Restored',
          message: 'Your director account has been restored.',
        });
      }
    } catch (error) {
      console.error('Failed to toggle archive', error);
      setDirectors((prev) => prev.map((d) => (d.id === id ? { ...d, archived } : d)));
      setAccountActionError('Could not update archive status. Please try again.');
    }
  };

  const deleteDirectorPermanently = async (id: string, password: string) => {
    if (!canMutateAccounts) {
      setAccountActionError('Read-only mode: sign in with Firebase credentials to manage accounts.');
      return;
    }
    setDeletingDirectorId(id);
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
      setDirectors((prev) => prev.filter((d) => d.id !== id));
      toast.success('Account permanently deleted.');
    } catch (error) {
      console.error('Failed to delete director account', error);
      toast.error('Could not delete account. Please try again.');
    } finally {
      setDeletingDirectorId(null);
    }
  };

  const handleApproval = async (pendingId: string, action: 'approve' | 'reject', reason?: string) => {
    setIsActingOnApproval(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/approve-pending', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ pendingId, action, rejectionReason: reason }),
      });
      const data = await res.json() as { ok?: boolean; error?: string; staffCredentials?: unknown; mailForward?: MailForwardState; credentialsMail?: unknown };
      if (!data.ok) throw new Error(data.error ?? 'Unknown error');
      // An approved staff_account comes back with the account's temporary password. This response
      // is the only time it exists outside Firebase Auth, so it is shown now or never.
      const credentials = action === 'approve' ? readStaffCredentials(data.staffCredentials) : null;
      if (credentials) setStaffCredentials(credentials);
      setCredentialsMail(credentials ? readCredentialsMail(data.credentialsMail) : null);
      toast.success(
        credentials ? 'Staff account created.' : action === 'approve' ? 'Request approved.' : 'Request rejected.',
        credentials && data.mailForward
          ? {
              description:
                data.mailForward === 'active'
                  ? 'Their work email forwards to their personal inbox.'
                  : data.mailForward === 'awaiting-confirmation'
                    ? 'Cloudflare emailed their personal inbox a confirmation link; work mail forwards once they click it.'
                    : 'Work mail forwarding was not set up. The Director can set it up from their staff list.',
            }
          : undefined
      );
      setRejectDialogOpen(false);
      setRejectTargetId(null);
      setRejectReason('');
    } catch (err) {
      console.error('[approvals]', err);
      toast.error('Could not process request. Please try again.');
    } finally {
      setIsActingOnApproval(false);
    }
  };


  // Respondent feedback 2026-10-27 (item 10): amounts follow the header's eye switch, hidden by default.
  const formatPeso = useMoneyFormatter();
  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    if (ref.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const staffAccountRequests = pendingApprovals.filter((item) => item.status === 'pending' && item.type === 'staff_account');

  if (currentPage === 'approvals') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="space-y-6">
          <PageHeader
            eyebrow="Company owner"
            title="Accountant Activity"
            description="What the accountant has recorded: transactions, payment schedules and new listings. View only; nothing waits for your approval."
          />

          {staffAccountRequests.length > 0 ? (
            <div className="space-y-3">
              <p className="text-sm font-semibold">Staff account requests waiting for you</p>
              {staffAccountRequests.map((item) => (
                <Card key={item.id}>
                  <CardContent className="py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs capitalize">
                            {item.type.replace(/_/g, ' ')}
                          </Badge>
                          <span className="figure text-xs text-muted-foreground">
                            {formatDate(item.submittedAt)}
                          </span>
                        </div>
                        <p className="font-medium text-sm">{item.summary}</p>
                        <p className="text-xs text-muted-foreground">Submitted by {item.submittedByName} ({item.submittedByRole})</p>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <Button size="sm" variant="outline" className="text-destructive hover:bg-destructive/10 border-destructive/40"
                          onClick={() => { setRejectTargetId(item.id); setRejectDialogOpen(true); }}
                          disabled={isActingOnApproval}>
                          Reject
                        </Button>
                        <Button size="sm" onClick={() => handleApproval(item.id, 'approve')} disabled={isActingOnApproval}>
                          Approve
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : null}

          <AccountantActivityLog
            items={pendingApprovals.filter((item) => ACCOUNTANT_ACTIVITY_TYPES.includes(item.type))}
            formatDate={formatDate}
          />

          <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reject Request</DialogTitle>
                <DialogDescription>Provide a reason for rejection (optional).</DialogDescription>
              </DialogHeader>
              <Textarea
                placeholder="Reason for rejection..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
              />
              <DialogFooter>
                <Button variant="outline" onClick={() => setRejectDialogOpen(false)}>Cancel</Button>
                <Button variant="destructive" disabled={isActingOnApproval}
                  onClick={() => rejectTargetId && handleApproval(rejectTargetId, 'reject', rejectReason)}>
                  Confirm Reject
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <StaffCredentialsDialog
            credentials={staffCredentials}
            credentialsMail={credentialsMail}
            onClose={() => setStaffCredentials(null)}
          />
        </div>
      </div>
    );
  }

  if (currentPage === 'directors') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Company owner"
          title="Director Accounts"
          description="Create, archive and restore director accounts."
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
            <CardTitle>New Director</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium block mb-1">Full Name</label>
                <Input
                  value={directorForm.name}
                  onChange={(e) => setDirectorForm((p) => ({ ...p, name: typePersonName(e.target.value) }))}
                  placeholder="Maria Santos"
                  autoComplete="off"
                  maxLength={ACCOUNT_TEXT_MAX_LENGTH}
                />
              </div>
              <div>
                <label htmlFor="new-director-email" className="text-sm font-medium block mb-1">Email</label>
                <StaffEmailInput
                  id="new-director-email"
                  value={directorForm.email}
                  onChange={(email) => setDirectorForm((p) => ({ ...p, email }))}
                  placeholder="maria.santos"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="new-director-forward" className="text-sm font-medium block mb-1">Personal email</label>
                <Input
                  id="new-director-forward"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={directorForm.forwardTo}
                  onChange={(e) => setDirectorForm((p) => ({ ...p, forwardTo: e.target.value }))}
                  placeholder="maria.santos@gmail.com"
                  maxLength={ACCOUNT_TEXT_MAX_LENGTH}
                  aria-describedby="new-director-forward-help"
                />
                <p id="new-director-forward-help" className="mt-1 text-xs text-muted-foreground">
                  Mail sent to their @philview.org address is forwarded here, so password resets reach them.
                  Cloudflare emails this inbox a link to confirm it first.
                </p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              A temporary password is generated for them, shown to you once, and emailed to the
              personal email above. They choose their own password the first time they sign in.
            </p>
            <Button
              onClick={() => void createDirector()}
              disabled={!canMutateAccounts || isPending(DIRECTOR_ACCOUNT_KEY)}
            >
              <UserPlus className="h-4 w-4 mr-2" /> Create Director
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>All Directors</CardTitle>
          </CardHeader>
          <CardContent>
            {directors.length === 0 ? (
              <DashboardEmptyState
                title="No directors yet"
                description="Create the first director account to start delegating management access."
                icon={Users}
              />
            ) : (
              <div className="space-y-3">
                {directors.map((director) => (
                  <div key={director.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-3">
                    {/* QA #7: a 128-character unbroken name must wrap, not push the buttons off the row. */}
                    <div className="min-w-0 break-words">
                      <p className="font-semibold">{director.name}</p>
                      <p className="text-sm text-muted-foreground">{director.email}</p>
                      <JoinedDate record={director} />
                      <StaffMailForwardLine
                        uid={director.id}
                        status={mailStatuses[director.id]}
                        canManage={canMutateAccounts && !director.archived}
                        onChanged={refreshMailStatuses}
                      />
                      {director.tempPasswordNote ? (
                        <p className="mt-1 text-xs text-muted-foreground">{director.tempPasswordNote}</p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <DomainStatus domain="account" status={director.archived ? 'archived' : 'active'} label={director.archived ? 'Archived' : 'Active'} />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canMutateAccounts}
                        onClick={() => toggleArchiveDirector(director.id, director.archived ?? false)}
                      >
                        {director.archived ? 'Restore' : 'Archive'}
                      </Button>
                      {director.archived ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={!canMutateAccounts || deletingDirectorId === director.id}
                            >
                              Delete Permanently
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Permanently delete this account?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will remove {director.name}&apos;s sign-in access and account record.
                                This cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                className={buttonVariants({ variant: 'destructive' })}
                                onClick={() => setConfirmDeleteDirectorId(director.id)}
                              >
                                Delete Permanently
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        {/* QG-10: deleting an account asks for the password first. */}
        <ReauthDialog
          open={confirmDeleteDirectorId !== null}
          onOpenChange={(open) => { if (!open) setConfirmDeleteDirectorId(null); }}
          description="Enter your password to permanently delete this account."
          keepSession
          onConfirmed={(password) => { if (confirmDeleteDirectorId) void deleteDirectorPermanently(confirmDeleteDirectorId, password); }}
        />
        {/* New Director's one-time password. It rendered only on the Approvals page, so a director
            created here never showed it (found 2026-10-18). */}
        <StaffCredentialsDialog
          credentials={staffCredentials}
          credentialsMail={credentialsMail}
          onClose={() => setStaffCredentials(null)}
        />
      </div>
    );
  }

  // Default dashboard
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        eyebrow="Company owner"
        title="Company Owner Dashboard"
        description="Monitor all roles, properties, and appointments"
      />

      {/* QA #3: one strip, two rows. The second row holds the two money figures the System
          Overview card used to carry -- the only ones no chart on this page shows. */}
      <div className="mb-10 divide-y divide-border rounded-surface border border-border bg-card">
        <div className="stat-strip grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <button
            type="button"
            onClick={() => scrollToSection(directorsRef)}
            className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
          >
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Directors</p>
              {/* QA #12: "Active directors" counts active ones; this used to include archived. */}
              <p className="figure mt-1 text-2xl font-semibold text-foreground">{directorTally.active}</p>
              <p className="text-xs text-muted-foreground">
                Active directors · <span className="figure">{directorTally.archived}</span> archived
              </p>
            </div>
            <Users className="h-5 w-5 shrink-0 text-muted-foreground" />
          </button>

          <button
            type="button"
            onClick={() => scrollToSection(staffRef)}
            className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
          >
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Staff Accounts</p>
              <p className="figure mt-1 text-2xl font-semibold text-foreground">
                {roleCounts.brokers + roleCounts.accountants + roleCounts.marketing}
              </p>
              {/* QA #3 review: scope §7.1 lists broker, accountant and marketing coordinator
                  accounts as separate overview items. The System Overview card carried the split;
                  removing it left only this sum. Same counts as the sum above, no new listener. */}
              <p className="text-xs text-muted-foreground">
                Broker <span className="figure">{roleCounts.brokers}</span> · Accountant{' '}
                <span className="figure">{roleCounts.accountants}</span> · Marketing{' '}
                <span className="figure">{roleCounts.marketing}</span>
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

          {/* Mock defense 2026-10-21 (M4): total and active customers are separate figures. */}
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

          <div className="flex items-center justify-between gap-3 px-6 py-5 text-left">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Active / Inactive Accounts</p>
              <p className="figure mt-1 text-2xl font-semibold text-foreground">
                {activeInactiveSummary.active} <span className="text-muted-foreground">/</span> {activeInactiveSummary.archived}
              </p>
              <p className="text-xs text-muted-foreground">Directors, staff, and customers</p>
            </div>
            <Users className="h-5 w-5 shrink-0 text-muted-foreground" />
          </div>

          <button
            type="button"
            onClick={() => scrollToSection(unitsRef)}
            className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
          >
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Available Units</p>
              <p className="figure mt-1 text-2xl font-semibold text-foreground">{availableProperties.length}</p>
              <p className="text-xs text-muted-foreground">Ready for sale</p>
            </div>
            <Building2 className="h-5 w-5 shrink-0 text-muted-foreground" />
          </button>
        </div>

        <div className="stat-strip grid grid-cols-1 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 px-6 py-5 text-left">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Outstanding Balance</p>
              <p className="figure mt-1 text-2xl font-semibold text-foreground">
                {formatPeso(financialSummary.totalOutstanding)}
              </p>
              <p className="text-xs text-muted-foreground">Still owed across all customer accounts</p>
            </div>
            <Banknote className="h-5 w-5 shrink-0 text-muted-foreground" />
          </div>

          <div className="flex items-center justify-between gap-3 px-6 py-5 text-left">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Overdue Schedules</p>
              <p
                className={`figure mt-1 text-2xl font-semibold ${
                  financialSummary.overdueCount > 0 ? 'text-destructive' : 'text-foreground'
                }`}
              >
                {financialSummary.overdueCount}
              </p>
              <p className="text-xs text-muted-foreground">Payment schedules with an overdue payment</p>
            </div>
            <CalendarClock className="h-5 w-5 shrink-0 text-muted-foreground" />
          </div>
        </div>
      </div>

      {/* Mock defense 2026-10-21 (M20, M21): the scope's §7.1 order, top to bottom -- accounts,
          then recent system interactions, property records, appointments, and the graphs last. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8 lg:[&>*:last-child:nth-child(odd)]:col-span-2 [&>div>[data-slot=card]]:h-full">
        <div ref={directorsRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Directors</CardTitle>
            </CardHeader>
            <CardContent>
              {directors.length === 0 ? (
                <EmptyState
                  icon={ShieldCheck}
                  title="No directors yet."
                  hint="Create a director account to delegate operational approvals."
                />
              ) : (
                <ExpandableList
                  items={directors}
                  label="directors"
                  className="space-y-3"
                  renderItem={(director) => (
                    <div key={director.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{director.name}</p>
                        <p className="text-sm text-muted-foreground">{director.email}</p>
                      </div>
                      <DomainStatus domain="account" status={director.archived ? 'archived' : 'active'} label={director.archived ? 'Archived' : 'Active'} />
                    </div>
                  )}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div ref={staffRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Staff Accounts</CardTitle>
            </CardHeader>
            <CardContent>
              {staffAccounts.length === 0 ? (
                <EmptyState
                  icon={Briefcase}
                  title="No staff accounts yet."
                  hint="Brokers, accountants and marketing coordinators appear here once created."
                />
              ) : (
                // Team QA 2026-10-27 (QC-2): each account's status, in role order like the Director's
                // Staff Directory. Still the home page's four-row preview (QA #5).
                <ExpandableList
                  items={sortStaffByRole(staffAccounts)}
                  label="staff accounts"
                  className="space-y-3"
                  renderItem={(staff) => (
                    <div key={staff.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 break-words">
                        <p className="font-medium">{staff.name}</p>
                        <p className="text-sm text-muted-foreground">{staff.email}</p>
                        <JoinedDate record={staff} />
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <DomainStatus domain="account" status={staff.archived ? 'archived' : 'active'} label={staff.archived ? 'Archived' : 'Active'} />
                        <Badge variant="secondary">{staff.role}</Badge>
                      </div>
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
              <CardTitle>Customers</CardTitle>
            </CardHeader>
            <CardContent>
              {customers.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No customers yet."
                  hint="Customer accounts appear here as people sign up."
                />
              ) : (
                <ExpandableList
                  items={customers}
                  label="customers"
                  className="space-y-3"
                  renderItem={(customer) => (
                    <div key={customer.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{customer.name}</p>
                        <p className="text-sm text-muted-foreground">{customer.email}</p>
                        <JoinedDate record={customer} />
                      </div>
                      <DomainStatus domain="account" status={customer.archived ? 'archived' : 'active'} label={customer.archived ? 'Archived' : 'Active'} />
                    </div>
                  )}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mb-8">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>Recent Activities</CardTitle>
            <p className="text-sm text-muted-foreground">
              Live updates from accounts, inquiries, appointments, financial records, properties, and interior approvals.
            </p>
          </div>
          {/* Mock defense 2026-10-21: the Owner's feed had no filter, unlike the Director's. */}
          <Select value={activityActorFilter} onValueChange={(value) => setActivityActorFilter(value as ActivityActorFilter)}>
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
                icon={Activity}
                title="No recorded actions by this role yet."
                hint="Only records that store who acted can be attributed."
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8 lg:[&>*:last-child:nth-child(odd)]:col-span-2 [&>div>[data-slot=card]]:h-full">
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

        <Card>
          <CardHeader>
            <CardTitle>Property Summary</CardTitle>
          </CardHeader>
          <CardContent>
            {/* M20: the counts sit with the property records (scope §7.1), not above the accounts. */}
            <PropertySummary properties={properties} className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4" />
            <ExpandableList
              items={properties}
              label="properties"
              className="space-y-3"
              renderItem={(property) => (
                <div key={property.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">{property.name}</p>
                    <p className="text-sm text-muted-foreground">{property.location}</p>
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

      <div className="mb-10">
        <Card>
          <CardHeader>
            <CardTitle>Recent Appointments</CardTitle>
          </CardHeader>
          <CardContent>
            <ExpandableList
              items={appointments}
              label="appointments"
              className="space-y-3"
              renderItem={(appt) => (
                <div key={appt.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">{appt.clientName}</p>
                    <p className="text-sm text-muted-foreground"><span className="figure">{formatDate(appt.date)}</span> at {formatAppointmentTime(appt.time)}</p>
                  </div>
                  <DomainStatus domain="appointment" status={appt.status} />
                </div>
              )}
            />
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-foreground">Analytics</h2>
        <AnalyticsSection>
          <CategoryBars
            title="Properties by status"
            points={analytics.propertiesByStatus}
            statusHue={propertyStatusHue}
            emptyNote="No properties listed yet."
          />
          <CategoryBars
            title="Accounts, active vs archived"
            points={analytics.accountsSplit}
            emptyNote="No user accounts yet."
          />
          <TrendLine title="Inquiries per month" points={analytics.inquiriesTrend} />
          <CategoryBars
            title="Appointments by status"
            points={analytics.appointmentsByStatus}
            emptyNote="No appointments booked yet."
          />
          <TrendLine title="Appointments per month" points={analytics.appointmentsTrend} />
          <CurrencyTrend
            title="Payments received per month"
            points={analytics.revenueTrend}
            emptyNote="No payments recorded yet. The financial ledger is empty."
          />
          <CategoryBars
            title="Accountant activity by status"
            points={analytics.approvalsByStatus}
            emptyNote="The accountant has not recorded anything yet."
          />
        </AnalyticsSection>
      </div>
    </div>
  );
}


