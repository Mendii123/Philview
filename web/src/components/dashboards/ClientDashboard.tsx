'use client';
import { formatPropertyPrice } from '@/lib/propertyPricing';
import { isLotOnly } from '@/lib/propertyImages';
import { CharCount } from '@/components/CharCount';
import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '../ui/command';
import { Calendar, Banknote, MapPin, Smartphone, Eye, House, Map, X, Printer, Heart, Check, ChevronsUpDown, Receipt, FileText, MessageSquare, CalendarDays, Building2, LandPlot, Tag } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { AvailableLotsView } from '../AvailableLotsView';
import { openPhilipChat, tellPhilipChat } from '@/lib/philipChat';
import {
  APPOINTMENT_FORM_ONLY_NOTE,
  APPOINTMENT_REQUEST_FAILED_NOTE,
  appointmentRequestSentNote,
} from '@/lib/chatAnnouncements';
import { lotLabel, formatLotArea } from '@/lib/lotGeometry';
import { subscribeToLots, type Lot } from '@/lib/lots';
import { type Property } from '../data/mockData';
import type { AppointmentPrefill, ClientAction } from '@/types/actions';
import { describeUpcomingAppointments } from '@/lib/dashboardSummary';
import { PropertyCard } from '../PropertyCard';
import { PropertyCompareBar } from '../PropertyCompare';
import { MAX_COMPARE, toggleCompare } from '@/lib/propertyCompare';
import { PropertyMapView } from '../PropertyMapView';
import { fetchProperties, type PropertyRecord } from '@/lib/properties';
import { createAppointmentForUser, cancelAppointment, dismissAppointmentForClient, rescheduleAppointment, formatAppointmentTime, isAppointmentPast, type AppointmentRecord } from '@/lib/appointments';
import { EVENT_CATEGORIES, EVENT_CATEGORY_LABELS, type EventCategory } from '@/lib/eventCategory';
import { ensureUserProfile, type UserProfile } from '@/lib/userProfile';
import type { User } from '@/types/user';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebaseClient';
import {
  mapAccountBalanceDoc,
  mapFinancialTransactionDoc,
  mapPaymentScheduleDoc,
  type AccountBalanceRecord,
  type FinancialTransactionRecord,
  type PaymentScheduleRecord,
} from '@/lib/financial';
import {
  mapQuotationDoc,
  isQuotationExpired,
  canRespondToQuotation,
  respondToQuotation,
  type QuotationRecord,
} from '@/lib/quotations';
import { createInquiry, fetchInquiriesForUser, type InquiryRecord } from '@/lib/inquiries';
import {
  cancelDocumentRequest,
  createDocumentRequest,
  documentRequestProblem,
  customerDocumentStatusLabel,
  fetchDocumentRequestsForUser,
  subscribeToDocumentRequestsForUser,
  DOCUMENT_REQUEST_TYPES,
  type DocumentRequestRecord,
  type DocumentRequestType,
} from '@/lib/documentRequests';
import { QuotationPrintView } from '../QuotationPrintView';
import { COMPANY_PRIMARY_OFFICE, COMPANY_EMAIL, COMPANY_FOUNDING_YEAR } from '@/lib/companyInfo';
import { formatCurrency } from '@/lib/currency';
import { useMoneyFormatter } from '@/lib/moneyVisibility';
import { ExportStatementButton } from '../ExportStatementButton';
import { newestFirst, recordTime } from '@/lib/newestFirst';
import { RecordDates } from '../RecordDates';
import {
  subscribeToWishlist,
  loadSavedLots,
  saveLot,
  removeSavedLot,
  saveToWishlist,
  removeFromWishlist,
  selectWishlistProperties,
  isPropertySaved,
  type WishlistEntry,
} from '@/lib/wishlist';
import { toast } from 'sonner';
import { useGuardedWrite } from '@/lib/useGuardedWrite';
import dynamic from 'next/dynamic';
import { RouteFallback } from '@/components/RouteFallback';

// Its own chunk: the 3D preview pulls in the GLB merge, which no other client page needs.
const ClientInteriorRequests = dynamic(
  () => import('@/components/ClientInteriorRequests').then((m) => m.ClientInteriorRequests),
  { ssr: false, loading: () => <RouteFallback /> }
);
import { ConfirmDestructive } from '@/components/ConfirmDestructive';
import { APPOINTMENT_SLOT_TAKEN, appointmentSlotProblem, appointmentTimeSlots, hasOwnAppointmentAt, formatTimeSlot, parseStrictTimeInput, to12HourTimeInput } from '@/lib/appointmentTime';
import { Notice } from '@/components/Notice';
import { paymentScheduleHue } from '@/lib/statusColors';
import { buildMyPropertiesView } from '@/lib/myProperties';
import { heldPropertyIds, isListingRestricted } from '@/lib/listingAccess';
import type { PurchaseProgress } from '@/lib/purchaseProgress';
import { listenCustomerPurchaseProgress } from '@/lib/purchaseProgressStore';
import { MyPropertiesPage } from '@/components/MyPropertiesPage';
import { StatusMark } from '@/components/StatusMark';
import { DomainStatus } from '@/components/DomainStatus';
import { PageHeader } from '../PageHeader';
import { formatDate, formatDateTime } from '@/lib/dateFormat';
import { AppointmentDatePicker } from '@/components/AppointmentDatePicker';
import { PROPERTY_SORTS, sortProperties, type PropertySort } from '@/lib/propertySort';
import type { BrowseView } from '@/lib/browseView';
import { Input } from '../ui/input';
import { ReplyThread } from '../ReplyThread';

// Q87 M12: saving then unsaving showed "Saved" and then "Removed" stacked behind it. One id, so the
// newer message replaces the older one.
const WISHLIST_TOAST_ID = 'wishlist';

interface ClientDashboardProps {
  currentPage: string;
  onNavigate: (page: string) => void;
  appointmentPrefill?: AppointmentPrefill;
  /** Opens the booking form for a listing on the Appointments page (Q87 H1). */
  onScheduleViewing?: (propertyId: string) => void;
  clientAction?: ClientAction | null;
  onActionHandled?: () => void;
  currentUser: User;
  /** Q87 N3: the Browse view named in the URL when this mounted; `AppShell` reads and writes it. */
  initialBrowseView?: BrowseView;
  onBrowseViewChange?: (view: BrowseView) => void;
}


export function ClientDashboard({
  currentPage,
  onNavigate,
  appointmentPrefill,
  onScheduleViewing,
  clientAction,
  onActionHandled,
  currentUser,
  initialBrowseView = 'grid',
  onBrowseViewChange,
}: ClientDashboardProps) {
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  // Starts TRUE, like `isLoadingAppointments` below. The load effect sets it true anyway, but one
  // commit too late: an action Philip handed over together with a navigation arrives with this
  // dashboard's FIRST render, and the action effect then saw "not loading" beside the mock list,
  // matched nothing, and marked the action handled. A confirmed booking for a real property was
  // turned into "no specific property" and never sent (found 2026-10-02).
  const [isLoadingProperties, setIsLoadingProperties] = useState(true);
  const [hasLoadedProperties, setHasLoadedProperties] = useState(false);
  // C33. Saved property ids only — never a copy of the property, which would go stale
  // the moment staff edit it. Joined against `properties` at render time.
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  // Estate parcels a customer can book a viewing for. Only `available` ones are offered:
  // an unrecognised status maps to `not-available` upstream so the safe failure is refusing
  // to offer a parcel, and a booking form must not undo that.
  const [availableLots, setAvailableLots] = useState<Lot[]>([]);
  const [selectedLot, setSelectedLot] = useState<Lot | null>(null);
  const [isLoadingWishlist, setIsLoadingWishlist] = useState(true);
  const [wishlistError, setWishlistError] = useState<string | null>(null);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  // 'lots' is the third view: estate LAND with no house on it. Kept as a view mode rather than
  // a filter because a lot is not a property -- different collection, different shape, and one
  // house design can sit on many parcels. See `AvailableLotsView`.
  const [viewMode, setViewMode] = useState<BrowseView>(initialBrowseView);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const handleToggleCompare = (property: Property) => {
    if (!compareIds.includes(property.id) && compareIds.length >= MAX_COMPARE) {
      toast.info(`You can compare up to ${MAX_COMPARE} properties. Untick one first.`);
      return;
    }
    setCompareIds(ids => toggleCompare(ids, property.id));
  };
  // Q87 N3: report the view so the URL can carry it. Only on Browse: other pages have no view.
  useEffect(() => {
    if (currentPage === 'properties') onBrowseViewChange?.(viewMode);
  }, [currentPage, onBrowseViewChange, viewMode]);
  // Q87 L12: saved parcels. Read once (see `loadSavedLots`); a toggle updates this list itself.
  const [savedLotIds, setSavedLotIds] = useState<string[]>([]);
  useEffect(() => {
    if (!currentUser.id) return;
    let cancelled = false;
    loadSavedLots(currentUser.id)
      .then((ids) => {
        if (!cancelled) setSavedLotIds(ids);
      })
      .catch((error) => console.error('Failed to load saved lots', error));
    return () => {
      cancelled = true;
    };
  }, [currentUser.id]);
  const toggleSaveLot = React.useCallback(
    async (lot: Lot, isSaved: boolean) => {
      if (!currentUser.id) return;
      try {
        if (isSaved) {
          await removeSavedLot(currentUser.id, lot.id);
          setSavedLotIds((ids) => ids.filter((id) => id !== lot.id));
          toast.success(`Removed ${lotLabel(lot)} from your saved lots.`, { id: WISHLIST_TOAST_ID });
        } else {
          await saveLot(currentUser.id, lot.id);
          setSavedLotIds((ids) => (ids.includes(lot.id) ? ids : [lot.id, ...ids]));
          toast.success(`Saved ${lotLabel(lot)}.`, { id: WISHLIST_TOAST_ID });
        }
      } catch (error) {
        console.error('Failed to update saved lots', error);
        toast.error(isSaved ? 'Could not remove that lot.' : 'Could not save that lot.');
      }
    },
    [currentUser.id]
  );
  // Q87 N2: the parcel an Available Lots card sent the customer to the map for.
  const [focusLot, setFocusLot] = useState<Lot | null>(null);
  const [appointmentDate, setAppointmentDate] = useState('');
  const [appointmentTime, setAppointmentTime] = useState('10:00');
  // UI-only: what the customer actually types/picks for Preferred Time. `appointmentTime` above
  // stays the single canonical 24-hour value everything else reads (the chatbot auto-submit path,
  // the Firestore write, reset defaults). These two are re-derived from it via `applyCanonicalTime`
  // wherever it is set programmatically, and converted back by `parseStrictTimeInput()` on submit.
  const [appointmentTimeInput, setAppointmentTimeInput] = useState('10:00');
  const [appointmentIsPm, setAppointmentIsPm] = useState(false);
  const [appointmentType, setAppointmentType] = useState<AppointmentRecord['type']>('Residential Consultation');
  const [appointmentNotes, setAppointmentNotes] = useState('');
  // Team QA 2026-10-27 (QC-14): what a Venues & Events request is for; required on that path.
  const [eventCategory, setEventCategory] = useState<EventCategory | ''>('');
  const [contactPreference, setContactPreference] = useState('');
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | 'none'>('none');
  // Phase 0: the scheduling dialog's property field used to be a plain native select listing every
  // property with no filter -- fine at a handful of listings, a scroll marathon past that. This is
  // the combobox's own open state, not part of the committed selection.
  const [propertyComboOpen, setPropertyComboOpen] = useState(false);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [respondedAppointments, setRespondedAppointments] = useState<AppointmentRecord[]>([]);
  const [myInquiries, setMyInquiries] = useState<InquiryRecord[]>([]);
  const [isLoadingInquiries, setIsLoadingInquiries] = useState(false);
  const [documentRequests, setDocumentRequests] = useState<DocumentRequestRecord[]>([]);
  // Q69 guard for the customer's own Cancel request button (in-flight disable + one write at a time).
  const { isPending: isDocumentWritePending, guard: guardDocumentWrite } = useGuardedWrite();
  const [isLoadingDocumentRequests, setIsLoadingDocumentRequests] = useState(false);
  const [requestDocType, setRequestDocType] = useState<DocumentRequestType>(DOCUMENT_REQUEST_TYPES[0]);
  const [requestDocNotes, setRequestDocNotes] = useState('');
  const [isSubmittingDocRequest, setIsSubmittingDocRequest] = useState(false);
  const [showAppointmentForm, setShowAppointmentForm] = useState(false);
  const [isFormCollapsed, setIsFormCollapsed] = useState(false);
  const [propertyQuery, setPropertyQuery] = useState('');
  const [propertySort, setPropertySort] = useState<PropertySort>('listed');
  const [propertyTypeFilter, setPropertyTypeFilter] = useState<'all' | string>('all');
  const [propertyStatusFilter, setPropertyStatusFilter] = useState<'all' | string>('all');
  const lastPrefillNonce = React.useRef<string | null>(null);
  const appointmentIdRef = React.useRef(1000);
  const lastClientActionId = React.useRef<string | null>(null);
  const responsesRef = React.useRef<HTMLDivElement | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accountBalance, setAccountBalance] = useState<AccountBalanceRecord | null>(null);
  const [financialTransactions, setFinancialTransactions] = useState<FinancialTransactionRecord[]>([]);
  const [paymentSchedules, setPaymentSchedules] = useState<PaymentScheduleRecord[]>([]);
  const [quotations, setQuotations] = useState<QuotationRecord[]>([]);
  const [respondingQuotationId, setRespondingQuotationId] = useState<string | null>(null);
  const [quotationToPrint, setQuotationToPrint] = useState<QuotationRecord | null>(null);
  const [isLoadingAppointments, setIsLoadingAppointments] = useState(true);
  const balanceRef = React.useRef<HTMLDivElement | null>(null);
  const appointmentsRef = React.useRef<HTMLDivElement | null>(null);
  const propertiesRef = React.useRef<HTMLDivElement | null>(null);

  /**
   * My Properties is a regrouping of `paymentSchedules` + `transactions`, both of which this
   * component already subscribes to. Deriving it here rather than in the page keeps the rule that
   * a new customer surface must not add a listener.
   */
  // QA #22: the customer's purchase steps. The one listener My Properties adds, because no stream
  // the dashboard already holds carries them; scoped to this customer and only while the page is open.
  const [purchaseProgress, setPurchaseProgress] = React.useState<PurchaseProgress[]>([]);
  React.useEffect(() => {
    if (currentPage !== 'myProperties' || !currentUser.id) return;
    return listenCustomerPurchaseProgress(currentUser.id, setPurchaseProgress, (error) => {
      console.warn('Could not load purchase progress', error);
    });
  }, [currentPage, currentUser.id]);

  const myPropertiesView = React.useMemo(
    () => buildMyPropertiesView(paymentSchedules, financialTransactions, properties),
    [paymentSchedules, financialTransactions, properties]
  );
  // One buyer per house: another customer's house shows photo, name and status only.
  const heldIds = React.useMemo(
    () => heldPropertyIds(paymentSchedules, financialTransactions),
    [paymentSchedules, financialTransactions]
  );

  // Respondent feedback 2026-10-27 (item 10): amounts follow the header's eye switch, hidden by default.
  const formatPeso = useMoneyFormatter();
  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    if (ref.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  const coerceDate = (value: unknown): Date | undefined => {
    if (!value) return undefined;
    if (value instanceof Date) return value;
    if (typeof value === 'string') {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? undefined : parsed;
    }
    if (typeof value === 'object') {
      const candidate = value as { toDate?: () => Date; seconds?: number };
      if (typeof candidate.toDate === 'function') {
        return candidate.toDate();
      }
      if (typeof candidate.seconds === 'number') {
        return new Date(candidate.seconds * 1000);
      }
    }
    return undefined;
  };
  const isCancelledStatus = (status?: string) => {
    const normalized = (status ?? '').trim().toLowerCase();
    return normalized === 'cancelled' || normalized === 'canceled' || normalized.includes('cancel');
  };
  const getPropertyLabel = (appointment: AppointmentRecord) => {
    const name = (appointment.propertyName ?? '').trim();
    const id = (appointment.propertyId ?? '').trim().toLowerCase();
    if (id && id !== 'n/a' && name) return name;
    if (name && name.toLowerCase() !== 'consultation') return name;
    return 'No specific property';
  };
  const shouldShowResponse = (appointment: AppointmentRecord) =>
    appointment.status !== 'Pending' || Boolean(appointment.responseNote);
  const customerTransactions =
    financialTransactions.length > 0
      ? financialTransactions.map((transaction) => ({
          label: transaction.description,
          amount: transaction.amount,
          date: transaction.recordedDate,
          type: transaction.amount >= 0 ? 'credit' : 'debit',
        }))
      : newestFirst(profile?.transactions ?? []);
  const totalCredits =
    financialTransactions.length > 0
      ? financialTransactions
          // A voided or cancelled row stays listed but no longer counts (team QA batch 6, QF-11).
          .filter((transaction) => transaction.status === 'completed' && transaction.amount > 0)
          .reduce((sum, transaction) => sum + transaction.amount, 0)
      : typeof profile?.credits === 'number'
        ? profile.credits
        : profile?.transactions?.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0) ?? 0;
  const totalDebits =
    financialTransactions.length > 0
      ? financialTransactions
          .filter((transaction) => transaction.status === 'completed' && transaction.amount < 0)
          .reduce((sum, transaction) => sum + transaction.amount, 0)
      : typeof profile?.debits === 'number'
        ? profile.debits
        : profile?.transactions?.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0) ?? 0;
  const currentBalance =
    typeof accountBalance?.availableBalance === 'number'
      ? accountBalance.availableBalance
      : profile?.balance ?? 0;
  const availableBalance =
    typeof accountBalance?.availableBalance === 'number'
      ? accountBalance.availableBalance
      : typeof profile?.available === 'number'
        ? profile.available
        : currentBalance; // profile.balance already nets credits and debits
  const activePaymentSchedule = paymentSchedules
    .slice()
    .sort((left, right) => {
      const leftTime = left.updatedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
      const rightTime = right.updatedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
      return rightTime - leftTime;
    })[0] ?? null;
  const overduePayments = activePaymentSchedule?.payments.filter((payment) => payment.status === 'overdue') ?? [];
  const nextOutstandingPayment =
    activePaymentSchedule?.payments.find((payment) => payment.status !== 'paid') ?? null;
  const paymentScheduleStatus = !activePaymentSchedule
    ? null
    : overduePayments.length > 0
      ? 'overdue'
      : nextOutstandingPayment
        ? 'active'
        : 'paid';
  const paymentScheduleStatusLabel =
    paymentScheduleStatus === 'overdue'
      ? 'Overdue'
      : paymentScheduleStatus === 'paid'
        ? 'Paid'
        : paymentScheduleStatus === 'active'
          ? 'Active'
          : null;
  // Was three tinted pills (`bg-red-100 text-red-700 border-red-200` and siblings) -- the shape
  // Bench rejected on the property badge. Payment status keeps its OWN hues (it is a different
  // domain object) but now shares the `StatusMark` shape, so no surface is left on the old one.
  const paymentScheduleStatusHue = paymentScheduleHue(paymentScheduleStatus);

  const nextAppointmentId = () => {
    appointmentIdRef.current += 1;
    return appointmentIdRef.current.toString();
  };

  const getConsultationTypeForProperty = (property: Property | null): AppointmentRecord['type'] => {
    if (!property) return 'Residential Consultation';
    const typeLower = (property.type ?? '').toLowerCase();
    if (typeLower.includes('industrial')) return 'Industrial Consultation';
    if (typeLower.includes('commercial')) return 'Commercial Consultation';
    return 'Residential Consultation';
  };

  const normalizeAppointmentType = (
    value: unknown,
    fallback: AppointmentRecord['type']
  ): AppointmentRecord['type'] => {
    if (typeof value !== 'string') return fallback;
    const lowered = value.toLowerCase();
    if (lowered.includes('payment') || lowered.includes('balance')) {
      return 'Payment/Balance Consultation';
    }
    if (lowered.includes('venue') || lowered.includes('event')) {
      return 'Venues & Events Consultation';
    }
    if (lowered.includes('industrial')) return 'Industrial Consultation';
    if (lowered.includes('commercial')) return 'Commercial Consultation';
    if (lowered.includes('residential')) return 'Residential Consultation';
    return fallback;
  };

  const formatIsoDate = (value: Date) => value.toISOString().split('T')[0];

  const normalizeDateValue = (value: unknown, fallback: Date): string => {
    if (typeof value !== 'string') return formatIsoDate(fallback);
    const trimmed = value.trim();
    if (!trimmed) return formatIsoDate(fallback);
    const lowered = trimmed.toLowerCase();
    if (lowered === 'today') return formatIsoDate(fallback);
    if (lowered === 'tomorrow') {
      const next = new Date(fallback);
      next.setDate(next.getDate() + 1);
      return formatIsoDate(next);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatIsoDate(parsed);
    }
    return formatIsoDate(fallback);
  };

  const normalizeTimeValue = (value: unknown, fallback: string): string => {
    if (typeof value !== 'string') return fallback;
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return fallback;
    const match = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if (!match) return fallback;
    const rawHours = Number(match[1]);
    const rawMinutes = match[2] ? Number(match[2]) : 0;
    if (Number.isNaN(rawHours) || Number.isNaN(rawMinutes)) return fallback;
    if (rawHours < 0 || rawHours > 23 || rawMinutes < 0 || rawMinutes > 59) return fallback;
    const meridiem = match[3];
    let hours = rawHours;
    if (meridiem) {
      if (meridiem === 'pm' && hours < 12) hours += 12;
      if (meridiem === 'am' && hours === 12) hours = 0;
    }
    return `${hours.toString().padStart(2, '0')}:${rawMinutes
      .toString()
      .padStart(2, '0')}`;
  };

  /**
   * The ONLY way `appointmentTime` should be set programmatically. It keeps the canonical value and
   * the two display states in agreement by construction, so a prefill or a reset can never leave the
   * field showing one time while the form holds another -- the exact divergence the old six-slot
   * dropdown had, where a chatbot prefill of "8pm" set 20:00 while the picker displayed "9:00 AM".
   * Deps are empty because React guarantees setState identities are stable.
   */
  const applyCanonicalTime = React.useCallback((value: string) => {
    setAppointmentTime(value);
    const seeded = to12HourTimeInput(value);
    setAppointmentTimeInput(seeded.text);
    setAppointmentIsPm(seeded.isPm);
  }, []);

  useEffect(() => subscribeToLots(
    (next) => setAvailableLots(next.filter((l) => l.status === 'available')),
    (error) => console.error('Failed to load lots for booking', error)
  ), []);

  const getDepartmentForType = (type: AppointmentRecord['type']): AppointmentRecord['department'] => {
    if (type === 'Payment/Balance Consultation') return 'accountant';
    if (type === 'Venues & Events Consultation') return 'marketing';
    return 'broker';
  };

  // C33 — the customer's saved properties. Subscribed for the whole session rather
  // than per-page, because the heart is drawn on the Browse Properties grid as well as
  // on the wishlist page, and the two must never disagree about what is saved.
  useEffect(() => {
    if (!currentUser.id) return;
    setIsLoadingWishlist(true);
    const unsubscribe = subscribeToWishlist(
      currentUser.id,
      (entries) => {
        setWishlist(entries);
        setIsLoadingWishlist(false);
      },
      (error) => {
        // Cleared here too, not just on success: cleared only on success, a permission
        // failure becomes a spinner that never stops.
        console.error('Failed to load wishlist', error);
        setWishlistError(error.message);
        setIsLoadingWishlist(false);
      }
    );
    return () => unsubscribe();
  }, [currentUser.id]);

  // A delisted save has no card, so no heart to un-save it with: without this it stays forever.
  const clearDelistedSaves = async (propertyIds: string[]) => {
    try {
      await Promise.all(propertyIds.map((id) => removeFromWishlist(currentUser.id, id)));
      toast.success('Removed from your saved properties.', { id: WISHLIST_TOAST_ID });
    } catch (error) {
      console.error('Failed to clear delisted saves', error);
      toast.error('Could not remove that property.');
    }
  };

  const toggleWishlist = React.useCallback(
    async (property: { id: string; name: string }) => {
      const saved = isPropertySaved(wishlist, property.id);
      try {
        // The snapshot listener drives the icon, so nothing is mirrored into local
        // state — one source, and no chance of the heart and the collection drifting.
        if (saved) {
          await removeFromWishlist(currentUser.id, property.id);
          toast.success(`Removed ${property.name} from your saved properties.`, { id: WISHLIST_TOAST_ID });
        } else {
          await saveToWishlist(currentUser.id, property.id);
          toast.success(`Saved ${property.name}.`, { id: WISHLIST_TOAST_ID });
        }
      } catch (error) {
        // Surfaced rather than logged: the customer took this action deliberately and
        // the listener will roll the icon back, so silence would look like a no-op.
        console.error('Failed to update wishlist', error);
        toast.error(saved ? 'Could not remove that property.' : 'Could not save that property.');
      }
    },
    [currentUser.id, wishlist]
  );

  const filteredProperties = React.useMemo(() => {
    const query = propertyQuery.trim().toLowerCase();
    const matching = properties.filter((property) => {
      const matchesQuery =
        !query ||
        property.name.toLowerCase().includes(query) ||
        property.location.toLowerCase().includes(query) ||
        property.type.toLowerCase().includes(query) ||
        (property.description ?? '').toLowerCase().includes(query) ||
        (property.features ?? []).some((f) => f.toLowerCase().includes(query));
      const matchesType =
        propertyTypeFilter === 'all' ||
        property.type.toLowerCase().includes(propertyTypeFilter.toLowerCase());
      const matchesStatus =
        propertyStatusFilter === 'all' ||
        property.status.toLowerCase() === propertyStatusFilter.toLowerCase();
      return matchesQuery && matchesType && matchesStatus;
    });
    return sortProperties(matching, propertySort);
  }, [properties, propertyQuery, propertySort, propertyStatusFilter, propertyTypeFilter]);

  // Keep responded list in sync
  useEffect(() => {
    setRespondedAppointments(
      appointments.filter((apt) => shouldShowResponse(apt))
    );
  }, [appointments]);

  // Client's own inquiries + staff responses, loaded when the My Inquiries page is opened, and for
  // the dashboard's Inquiries tile (scope 7.6: the dashboard overviews inquiries).
  useEffect(() => {
    if (currentPage !== 'inquiries' && currentPage !== 'dashboard') return;
    let isMounted = true;
    setIsLoadingInquiries(true);
    fetchInquiriesForUser(currentUser.id)
      .then((records) => {
        if (isMounted) setMyInquiries(records);
      })
      .catch((error) => {
        console.error('Failed to load inquiries', error);
      })
      .finally(() => {
        if (isMounted) setIsLoadingInquiries(false);
      });
    return () => {
      isMounted = false;
    };
  }, [currentPage, currentUser.id]);

  // Client's own document requests, LIVE while the My Documents page is open (team QA 2026-10-25).
  useEffect(() => {
    if (currentPage !== 'documents') return;
    setIsLoadingDocumentRequests(true);
    return subscribeToDocumentRequestsForUser(
      currentUser.id,
      (records) => {
        setDocumentRequests(records);
        setIsLoadingDocumentRequests(false);
      },
      (error) => {
        console.error('Failed to load document requests', error);
        setIsLoadingDocumentRequests(false);
      },
    );
  }, [currentPage, currentUser.id]);

  const createAppointment = React.useCallback(
    async (
      property: Property | null,
      dateValue: string,
      timeValue: string,
      silent?: boolean,
      typeValue: AppointmentRecord['type'] = 'Residential Consultation',
      notesValue?: string,
      contactValue?: string,
      lotForBooking?: Lot | null,
      categoryValue?: EventCategory
    ) => {
      const now = new Date();
      // Every web path books through here (the form, Philip's auto-submit, submit_appointment), so the
      // office-hours check covers them all; firestore.rules refuses the same write from any client.
      const slotProblem = appointmentSlotProblem(dateValue, timeValue, now) ?? (hasOwnAppointmentAt(appointments, dateValue, timeValue) ? APPOINTMENT_SLOT_TAKEN : null);
      if (slotProblem) {
        if (silent) tellPhilipChat(slotProblem);
        toast.error(slotProblem);
        return;
      }
      // A Venues & Events consultation is with marketing about a venue, never about a listing
      // (QA 2026-10-21: one was booked "for Villa Hasen"). Dropped here, so Philip's path is covered too.
      if (getDepartmentForType(typeValue) === 'marketing') {
        property = null;
        lotForBooking = null;
      }
      const newAppointment: AppointmentRecord = {
        id: nextAppointmentId(),
        userId: currentUser.id,
        clientName: currentUser.name,
        clientEmail: currentUser.email,
        propertyId: property?.id ?? 'n/a',
        // A lot booking puts the parcel LABEL in `propertyName` so every staff card, the
        // new-appointment notification and Android all render it with no change; `lotId`
        // below is the machine link. `propertyId` stays `n/a` -- a lot is not a property.
        propertyName: property?.name ?? (lotForBooking ? lotLabel(lotForBooking) : 'Consultation'),
        lotId: lotForBooking?.id,
        lotLabel: lotForBooking ? lotLabel(lotForBooking) : undefined,
        date: dateValue,
        time: timeValue,
        status: 'Pending',
        type: typeValue,
        department: getDepartmentForType(typeValue),
        notes: notesValue,
        contact: contactValue,
        // Only a Venues & Events request carries one; createAppointmentForUser strips undefined.
        eventCategory: getDepartmentForType(typeValue) === 'marketing' ? categoryValue : undefined,
        requestedAt: now,
        createdAt: now,
        updatedAt: now,
        persisted: false,
      };
      setAppointments((prev) => [newAppointment, ...prev]);
      // `silent` marks a request PHILIP sent after the customer confirmed it in the chat. It used to
      // mean "say nothing", and the customer was left looking at a filled form with no idea the
      // request had gone out (Bench, 2026-10-02). It is reported once it is really saved, in the
      // chat and as a toast, and a failure is reported in the chat too. A request the customer
      // sends with the form's own button still shows only its new Pending row, as before.
      try {
        const newId = await createAppointmentForUser(currentUser.id, newAppointment);
        setAppointments((prev) =>
          prev.map((apt) =>
            apt.id === newAppointment.id ? { ...newAppointment, id: newId, persisted: true } : apt
          )
        );
        if (silent) {
          toast.success('Appointment request sent. It is pending until our team confirms it.');
          tellPhilipChat(appointmentRequestSentNote(newAppointment));
        }
      } catch (error) {
        if (silent) tellPhilipChat(APPOINTMENT_REQUEST_FAILED_NOTE);
        console.error('Failed to save appointment', error);
        // Drop the optimistic row. Leaving it is worse than showing nothing: the customer
        // believes a viewing is booked, no staff member was notified, and the row vanishes on
        // the next snapshot with no explanation.
        setAppointments((prev) => prev.filter((apt) => apt.id !== newAppointment.id));
        toast.error('Could not send your appointment request. Please try again.');
      }
      setSelectedProperty(null);
      setSelectedPropertyId('none');
      setSelectedLot(null);
      setAppointmentNotes('');
      setContactPreference('');
      setAppointmentType('Residential Consultation');

      setRespondedAppointments((prev) => prev);
    },
    [appointments, currentUser.email, currentUser.id, currentUser.name]
  );
  const clientBalance = currentBalance;
  const clientAppointments = appointments;
  const activeAppointments = clientAppointments.filter((apt) => !isCancelledStatus(apt.status));
  // B42: the "Upcoming Appointments" tile counted every non-cancelled appointment regardless of
  // date, so an appointment weeks in the past still read as upcoming. Only that tile changes —
  // "Recent Appointments" and the full list below deliberately keep showing everything, so a
  // past-yet-unactioned appointment is never hidden from the customer, just no longer mislabelled.
  const upcomingAppointments = activeAppointments.filter(
    (apt) => !isAppointmentPast(apt.date, apt.time),
  );

  // Only real records may be opened or compared; an empty or failed load is not a sample catalogue.
  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setIsLoadingProperties(true);
      try {
        const data = await fetchProperties();
        if (isMounted) {
          setProperties(data);
          setHasLoadedProperties(true);
        }
      } catch (error) {
        console.error('Failed to load properties from Firestore', error);
        if (isMounted) {
          setHasLoadedProperties(false);
          toast.error('Properties could not be loaded. Please refresh and try again.');
        }
      } finally {
        if (isMounted) {
          setIsLoadingProperties(false);
        }
      }
    };
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  const findPropertyMatch = React.useCallback(
    (payload?: Record<string, unknown>) => {
      const propId = typeof payload?.propertyId === 'string' ? payload.propertyId : '';
      const query =
        typeof payload?.query === 'string'
          ? payload.query
          : typeof payload?.propertyName === 'string'
            ? payload.propertyName
            : '';
      if (propId) {
        return properties.find((p) => p.id === propId) ?? null;
      }
      if (query) {
        const lower = query.toLowerCase();
        return (
          properties.find((p) => p.name.toLowerCase().includes(lower)) ??
          properties.find((p) => p.location.toLowerCase().includes(lower)) ??
          null
        );
      }
      return null;
    },
    [properties]
  );

  const findAppointmentMatch = React.useCallback(
    (payload?: Record<string, unknown>, pendingOnly?: boolean) => {
      const appointmentId =
        typeof payload?.appointmentId === 'string' ? payload.appointmentId : '';
      const propertyName =
        typeof payload?.propertyName === 'string' ? payload.propertyName : '';
      const date = typeof payload?.date === 'string' ? payload.date : '';
      const time = typeof payload?.time === 'string' ? payload.time : '';
      const matchesStatus = (apt: AppointmentRecord) =>
        !pendingOnly || apt.status === 'Pending';
      const byId = appointmentId
        ? appointments.find((apt) => apt.id === appointmentId && matchesStatus(apt))
        : null;
      if (byId) return byId;
      return (
        appointments.find((apt) => {
          if (!matchesStatus(apt)) return false;
          const matchProperty =
            !propertyName || apt.propertyName.toLowerCase().includes(propertyName.toLowerCase());
          const matchDate = !date || apt.date === date;
          const matchTime = !time || apt.time === time;
          return matchProperty && matchDate && matchTime;
        }) ?? null
      );
    },
    [appointments]
  );

  // Handle client actions triggered by the chatbot
  React.useEffect(() => {
    if (!clientAction) return;
    if (clientAction.actionId && clientAction.actionId === lastClientActionId.current) {
      return;
    }
    const payload = clientAction.payload ?? {};
    if (
      (clientAction.name === 'filter_properties' ||
        clientAction.name === 'show_property' ||
        clientAction.name === 'schedule_appointment') &&
      isLoadingProperties
    ) {
      return;
    }
    if (clientAction.name === 'cancel_appointment' && isLoadingAppointments) {
      return;
    }
    // Q87 H1: the booking form lives on the Appointments page, and the navigation there remounts
    // this dashboard. Handled on the page the customer clicked from, the action was marked done
    // and the form it opened was thrown away with that instance. Wait for the page it belongs to.
    if (clientAction.name === 'schedule_appointment' && currentPage !== 'appointments') {
      return;
    }

    lastClientActionId.current = clientAction.actionId ?? null;
    if (clientAction.name === 'filter_properties') {
      const query =
        typeof payload.query === 'string'
          ? payload.query
          : typeof payload.location === 'string'
            ? payload.location
            : '';
      const type =
        typeof payload.type === 'string'
          ? payload.type
          : typeof payload.category === 'string'
            ? payload.category
            : 'all';
      const status = typeof payload.status === 'string' ? payload.status : 'all';
      setPropertyQuery(query);
      setPropertyTypeFilter(type || 'all');
      setPropertyStatusFilter(status || 'all');
      setViewMode('grid');
      setSelectedProperty(null);
      onNavigate('properties');
    }

    if (clientAction.name === 'clear_property_filters') {
      setPropertyQuery('');
      setPropertyTypeFilter('all');
      setPropertyStatusFilter('all');
      setSelectedProperty(null);
    }

    if (clientAction.name === 'set_view_mode') {
      const mode =
        typeof payload.mode === 'string'
          ? payload.mode
          : typeof payload.viewMode === 'string'
            ? payload.viewMode
            : '';
      if (mode === 'map' || mode === 'grid') {
        setFocusLot(null);
        setViewMode(mode);
      }
    }

    if (clientAction.name === 'show_property') {
      const match = findPropertyMatch(payload);
      if (match) {
        onNavigate(`property/${match.id}`);
      } else if (typeof payload.query === 'string' || typeof payload.propertyName === 'string') {
        const query =
          typeof payload.query === 'string' ? payload.query : (payload.propertyName as string);
        setPropertyQuery(query);
        setViewMode('grid');
        onNavigate('properties');
      }
    }

    if (clientAction.name === 'close_property') {
      // no-op: detail page handles its own back navigation
    }

    if (clientAction.name === 'schedule_appointment') {
      const match = findPropertyMatch(payload);
      const today = new Date();
      const autoSubmit = payload.autoSubmit === true;
      const noProperty =
        payload.noProperty === true ||
        (typeof payload.propertyName === 'string' &&
          payload.propertyName.toLowerCase().includes('no property')) ||
        (typeof payload.query === 'string' && payload.query.toLowerCase().includes('no property'));
      const dateValue = normalizeDateValue(payload.date, today);
      const timeValue = normalizeTimeValue(payload.time, '10:00');
      setSelectedProperty(match);
      setSelectedPropertyId(noProperty || !match ? 'none' : match.id);
      setShowAppointmentForm(true);
      setIsFormCollapsed(false);
      setAppointmentDate(dateValue);
      applyCanonicalTime(timeValue);
      const desiredType = normalizeAppointmentType(
        payload.type,
        getConsultationTypeForProperty(match ?? null)
      );
      setAppointmentType(desiredType);
      const notesValue = typeof payload.notes === 'string' ? payload.notes : '';
      const contactValue = typeof payload.contact === 'string' ? payload.contact : '';
      setAppointmentNotes(notesValue);
      setContactPreference(contactValue);

      const readyToSubmit =
        autoSubmit &&
        Boolean(dateValue) &&
        Boolean(timeValue) &&
        Boolean(desiredType) &&
        (noProperty || Boolean(match));

      if (readyToSubmit) {
        createAppointment(
          noProperty ? null : match,
          dateValue,
          timeValue,
          true,
          desiredType,
          notesValue || undefined,
          contactValue || undefined
        );
      } else if (autoSubmit) {
        // Confirmed in the chat, but it cannot be sent as it stands (no matching property). Say
        // so, or the customer assumes the request went out.
        tellPhilipChat(APPOINTMENT_FORM_ONLY_NOTE);
      }
    }

    if (clientAction.name === 'submit_appointment') {
      if (!appointmentDate || !appointmentTime) {
        tellPhilipChat('I could not send the request: the booking form has no date and time yet. Fill them in and press Request Appointment.');
        return;
      }
      const selected =
        selectedPropertyId !== 'none'
          ? properties.find((p) => p.id === selectedPropertyId) ?? selectedProperty
          : null;
      createAppointment(
        selected ?? null,
        appointmentDate,
        appointmentTime,
        true,
        appointmentType,
        appointmentNotes || undefined,
        contactPreference || undefined,
        undefined,
        eventCategory || undefined
      );
    }

    if (clientAction.name === 'reset_appointment_form') {
      setSelectedProperty(null);
      setSelectedPropertyId('none');
      setAppointmentNotes('');
      setContactPreference('');
      setAppointmentDate('');
      applyCanonicalTime('10:00');
      setAppointmentType('Residential Consultation');
      setIsFormCollapsed(true);
    }

    if (clientAction.name === 'toggle_appointment_form') {
      const collapsed = payload.collapsed === true;
      const expanded = payload.expanded === true;
      setShowAppointmentForm(true);
      if (expanded) {
        setIsFormCollapsed(false);
      } else if (collapsed) {
        setIsFormCollapsed(true);
      } else {
        setIsFormCollapsed((prev) => !prev);
      }
    }

    if (clientAction.name === 'view_confirmed_property') {
      toast.info('Property viewing completed!', {
        description: 'For an enhanced AR experience, download our mobile app.',
      });
    }

    if (clientAction.name === 'open_ar_view') {
      toast.info('AR viewing is available on mobile', {
        description: 'Download our mobile app for augmented reality property viewing.',
      });
    }

    if (clientAction.name === 'dismiss_appointment') {
      const target = findAppointmentMatch(payload);
      if (target) {
        setAppointments((prev) => prev.filter((apt) => apt.id !== target.id));
        setRespondedAppointments((prev) => prev.filter((apt) => apt.id !== target.id));
      }
    }

    if (clientAction.name === 'cancel_appointment') {
      const target = findAppointmentMatch(payload, true);
      if (target) {
        const cancelledStamp = new Date();
        setAppointments((prev) =>
          prev.map((apt) =>
            apt.id === target.id
              ? {
                  ...apt,
                  status: 'Cancelled',
                  responseNote: apt.responseNote ?? 'Cancelled by you',
                  cancelledAt: apt.cancelledAt ?? cancelledStamp,
                  updatedAt: cancelledStamp,
                }
              : apt
          )
        );
        if (target.persisted !== false) {
          void cancelAppointment(target.id, { clientName: target.clientName, propertyName: target.propertyName }).catch((error) => {
            console.error('Failed to cancel appointment', error);
          });
        }
      }
    }

    if (clientAction.name === 'reschedule_appointment') {
      const target = findAppointmentMatch(payload);
      const newDate = typeof payload.newDate === 'string' ? payload.newDate : '';
      const newTime = typeof payload.newTime === 'string' ? payload.newTime : '';
      if (!target || (target.status !== 'Pending' && target.status !== 'Confirmed')) {
        toast.error('Could not find an appointment to reschedule.');
      } else if (!newDate || !newTime) {
        toast.error('Please specify the new date and time.');
      } else if (appointmentSlotProblem(newDate, newTime)) {
        const problem = appointmentSlotProblem(newDate, newTime) as string;
        toast.error(problem);
        tellPhilipChat(problem);
      } else {
        const updatedStamp = new Date();
        setAppointments((prev) =>
          prev.map((apt) =>
            apt.id === target.id
              ? {
                  ...apt,
                  date: newDate,
                  time: newTime,
                  status: 'Pending',
                  responseNote: undefined,
                  updatedAt: updatedStamp,
                }
              : apt
          )
        );
        if (target.persisted !== false) {
          // The toast used to sit OUTSIDE this promise, so a rejected write still told the customer
      // their reschedule was sent -- and no staff notification had gone out.
      void rescheduleAppointment(target.id, newDate, newTime, { clientName: target.clientName, propertyName: target.propertyName }).catch((error) => {
            console.error('Failed to reschedule appointment', error);
          });
        }
        toast.success('Reschedule request sent.');
      }
    }

    if (clientAction.name === 'show_responses') {
      requestAnimationFrame(() => {
        responsesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    if (clientAction.name === 'escalate_inquiry') {
      const message =
        typeof payload.message === 'string' && payload.message.trim()
          ? payload.message.trim()
          : 'Customer requested escalation to staff via Philip.';
      const departmentRaw = payload.department;
      const department: 'broker' | 'accountant' | 'marketing' =
        departmentRaw === 'accountant' || departmentRaw === 'marketing' ? departmentRaw : 'broker';
      const propertyId = typeof payload.propertyId === 'string' ? payload.propertyId : 'n/a';
      // With no property named, the topic is the label staff see: a billing dispute filed as
      // "General Inquiry" read as mis-categorised on the accountant's list (QA 2026-10-13).
      const propertyName =
        typeof payload.propertyName === 'string'
          ? payload.propertyName
          : department === 'accountant'
            ? 'Billing & Payments'
            : department === 'marketing'
              ? 'Venues & Events'
              : 'General Inquiry';
      createInquiry({
        userId: currentUser.id,
        clientName: currentUser.name,
        clientEmail: currentUser.email,
        propertyId,
        propertyName,
        message,
        date: new Date().toISOString().split('T')[0],
        status: 'New',
        department,
      })
        .then(() => {
          toast.success('Sent! Our team will follow up with you soon.');
          // My Inquiries is a one-shot read: refresh it so Philip's hand-off shows on top at once.
          void fetchInquiriesForUser(currentUser.id).then(setMyInquiries).catch(() => undefined);
        })
        .catch((error) => {
          console.error('Failed to escalate inquiry', error);
          toast.error('Failed to send your request. Please try again.');
        });
    }

    onActionHandled?.();
  }, [
    appointments,
    clientAction,
    currentPage,
    currentUser,
    findAppointmentMatch,
    findPropertyMatch,
    isLoadingAppointments,
    isLoadingProperties,
    onActionHandled,
  ]);
  // Load user profile & appointments from Firestore (realtime)
  useEffect(() => {
    let isMounted = true;
    setIsLoadingAppointments(true);
    // Ensure profile exists
    void ensureUserProfile(currentUser.id, { allowWrite: false }).catch((err) =>
      console.error('Profile ensure failed', err)
    );

    const unsubProfile = onSnapshot(
      doc(db, 'users', currentUser.id),
      (snap) => {
        if (!isMounted) return;
        if (snap.exists()) {
          const data = snap.data({ serverTimestamps: 'estimate' }) as Partial<UserProfile>;
          const transactions = Array.isArray(data.transactions)
            ? (data.transactions as UserProfile['transactions'])
            : [];
          const creditsVal =
            typeof data.credits === 'number'
              ? data.credits
              : transactions.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
          const debitsVal =
            typeof data.debits === 'number'
              ? data.debits
              : transactions.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
          const balanceVal = typeof data.balance === 'number' ? data.balance : 0;
          setProfile({
            balance: balanceVal,
            transactions,
            credits: creditsVal,
            debits: debitsVal,
            available: typeof data.available === 'number' ? data.available : balanceVal + creditsVal + debitsVal,
          });
        } else {
          setProfile({ balance: 0, transactions: [], credits: 0, debits: 0, available: 0 });
        }
      },
      (error) => {
        console.error('Failed to subscribe profile', error);
        if (!isMounted) return;
        setProfile({ balance: 0, transactions: [], credits: 0, debits: 0, available: 0 });
      }
    );

    const unsubAccountBalance = onSnapshot(
      doc(db, 'accountBalances', currentUser.id),
      (snap) => {
        if (!isMounted) return;
        setAccountBalance(snap.exists() ? mapAccountBalanceDoc(snap) : null);
      },
      (error) => {
        console.error('Failed to subscribe account balance', error);
        if (!isMounted) return;
        setAccountBalance(null);
      }
    );

    const unsubFinancialTransactions = onSnapshot(
      query(collection(db, 'transactions'), where('customerId', '==', currentUser.id)),
      (snap) => {
        if (!isMounted) return;
        const loaded = snap.docs.map(mapFinancialTransactionDoc);
        loaded.sort((left, right) => {
          const leftTime = left.processedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
          const rightTime = right.processedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
          return rightTime - leftTime;
        });
        setFinancialTransactions(newestFirst(loaded));
      },
      (error) => {
        console.error('Failed to subscribe financial transactions', error);
        if (!isMounted) return;
        setFinancialTransactions([]);
      }
    );

    const unsubPaymentSchedules = onSnapshot(
      query(collection(db, 'paymentSchedules'), where('customerId', '==', currentUser.id)),
      (snap) => {
        if (!isMounted) return;
        const loaded = snap.docs.map(mapPaymentScheduleDoc);
        loaded.sort((left, right) => {
          const leftTime = left.updatedAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
          const rightTime = right.updatedAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
          return rightTime - leftTime;
        });
        setPaymentSchedules(newestFirst(loaded));
      },
      (error) => {
        console.error('Failed to subscribe payment schedules', error);
        if (!isMounted) return;
        setPaymentSchedules([]);
      }
    );

    const unsubQuotations = onSnapshot(
      query(collection(db, 'quotations'), where('customerId', '==', currentUser.id)),
      (snap) => {
        if (!isMounted) return;
        const loaded = snap.docs.map(mapQuotationDoc);
        loaded.sort((left, right) => {
          const leftTime = left.createdAt?.getTime() ?? 0;
          const rightTime = right.createdAt?.getTime() ?? 0;
          return rightTime - leftTime;
        });
        setQuotations(newestFirst(loaded));
      },
      (error) => {
        console.error('Failed to subscribe quotations', error);
        if (!isMounted) return;
        setQuotations([]);
      }
    );

    const q = query(collection(db, 'appointments'), where('userId', '==', currentUser.id));
    const unsubAppts = onSnapshot(q, (snap) => {
      if (!isMounted) return;
      const appts = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' }) as Partial<AppointmentRecord>;
        const createdAt = coerceDate((data as { createdAt?: unknown }).createdAt);
        const updatedAt = coerceDate((data as { updatedAt?: unknown }).updatedAt);
        const requestedAt =
          coerceDate((data as { requestedAt?: unknown }).requestedAt) ?? createdAt ?? undefined;
        return {
          id: d.id,
          userId: currentUser.id,
          clientName: data.clientName ?? '',
          clientEmail: data.clientEmail ?? '',
          propertyId: data.propertyId ?? '',
          propertyName: data.propertyName ?? '',
          date: data.date ?? '',
          time: data.time ?? '',
          status: (data.status as AppointmentRecord['status']) ?? 'Pending',
          type: (data.type as AppointmentRecord['type']) ?? 'Viewing',
          notes: (data as { notes?: string }).notes,
          contact: (data as { contact?: string }).contact,
          responseNote: data.responseNote,
          createdAt,
          updatedAt,
          requestedAt,
          approvedAt: coerceDate((data as { approvedAt?: unknown }).approvedAt),
          cancelledAt: coerceDate((data as { cancelledAt?: unknown }).cancelledAt),
          completedAt: coerceDate((data as { completedAt?: unknown }).completedAt),
          persisted: true,
          dismissedByClient: (data as { dismissedByClient?: boolean }).dismissedByClient ?? false,
        };
      }).filter((apt) => !apt.dismissedByClient);
      setAppointments(newestFirst(appts));
      // The latest staff update first, not the oldest booking (post-defense 2026-11-09).
      setRespondedAppointments(
        appts
          .filter((apt) => shouldShowResponse(apt))
          .sort((a, b) => (b.updatedAt?.getTime() ?? recordTime(b)) - (a.updatedAt?.getTime() ?? recordTime(a)))
      );
      setIsLoadingAppointments(false);
    }, (error) => {
      console.error('Failed to subscribe appointments', error);
      setIsLoadingAppointments(false);
    });

    return () => {
      isMounted = false;
      unsubProfile();
      unsubAccountBalance();
      unsubFinancialTransactions();
      unsubPaymentSchedules();
      unsubQuotations();
      unsubAppts();
    };
  }, [currentUser.id]);

  // Prefill appointment when triggered externally (e.g., chatbot)
  React.useEffect(() => {
    if (currentPage !== 'appointments') return;
    if (!appointmentPrefill) return;

    const incomingNonce = appointmentPrefill?.nonce || null;
    if (incomingNonce && incomingNonce === lastPrefillNonce.current) {
      return;
    }

    const property =
      (appointmentPrefill?.propertyId && properties.find((p) => p.id === appointmentPrefill.propertyId)) ||
      properties.find((p) => p.status === 'Available') ||
      properties[0];

    if (appointmentPrefill?.cancel) {
      const appointmentId =
        typeof appointmentPrefill.cancel?.appointmentId === 'string'
          ? appointmentPrefill.cancel.appointmentId
          : '';
      // Cancel a pending appointment that matches provided hints.
      const target = appointmentId
        ? appointments.find((apt) => apt.id === appointmentId && apt.status === 'Pending')
        : appointments.find((apt) => {
            if (apt.status !== 'Pending') return false;
            const matchProperty =
              !appointmentPrefill.cancel?.propertyName ||
              apt.propertyName.toLowerCase().includes(appointmentPrefill.cancel.propertyName.toLowerCase());
            const matchDate = !appointmentPrefill.cancel?.date || apt.date === appointmentPrefill.cancel.date;
            const matchTime = !appointmentPrefill.cancel?.time || apt.time === appointmentPrefill.cancel.time;
            return matchProperty && matchDate && matchTime;
          });
      if (target) {
        const cancelledStamp = new Date();
        setAppointments((prev) =>
          prev.map((apt) =>
            apt.id === target.id
              ? {
                  ...apt,
                  status: 'Cancelled',
                  responseNote: apt.responseNote ?? 'Cancelled by you',
                  cancelledAt: apt.cancelledAt ?? cancelledStamp,
                  updatedAt: cancelledStamp,
                }
              : apt
          )
        );
        if (target.persisted !== false) {
          void cancelAppointment(target.id, { clientName: target.clientName, propertyName: target.propertyName }).catch((error) => {
            console.error('Failed to cancel appointment', error);
          });
        }
      }
      lastPrefillNonce.current = incomingNonce;
      return;
    }

    if (property) {
      setSelectedPropertyId(property.id);
    } else {
      setSelectedPropertyId('none');
    }
    setShowAppointmentForm(true);
    setIsFormCollapsed(false);
    const today = new Date();
    setAppointmentDate(normalizeDateValue(appointmentPrefill?.date, today));
    applyCanonicalTime(normalizeTimeValue(appointmentPrefill?.time, '10:00'));
    setAppointmentType(getConsultationTypeForProperty(property ?? null));
    setAppointmentNotes('');
    setContactPreference('');

    // Auto-submit if requested and we have a property plus date/time
    if (appointmentPrefill?.autoSubmit && property) {
      const dateValue = normalizeDateValue(appointmentPrefill.date, today);
      const timeValue = normalizeTimeValue(appointmentPrefill.time, '10:00');
      createAppointment(property, dateValue, timeValue, true, getConsultationTypeForProperty(property));
      lastPrefillNonce.current = incomingNonce;
    } else {
      lastPrefillNonce.current = incomingNonce;
    }
  }, [appointmentPrefill, appointments, createAppointment, currentPage, properties]);

  const handleQuotationResponse = async (quotation: QuotationRecord, status: 'accepted' | 'declined') => {
    const guard = canRespondToQuotation(quotation);
    if (!guard.ok) {
      toast.error(guard.reason);
      return;
    }
    setRespondingQuotationId(quotation.id);
    try {
      await respondToQuotation(quotation.id, status);
      toast.success(status === 'accepted' ? 'Quotation accepted.' : 'Quotation declined.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to respond to quotation.');
    } finally {
      setRespondingQuotationId(null);
    }
  };

  if (currentPage === 'myProperties') {
    return (
      <MyPropertiesPage
        view={myPropertiesView}
        progress={purchaseProgress}
        onViewProperty={(propertyId) => onNavigate(`property/${propertyId}`)}
        onOpenBalance={() => onNavigate('balance')}
        onBrowseProperties={() => onNavigate('properties')}
      />
    );
  }

  if (currentPage === 'balance') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Customer portal"
          title="Account Balance"
          description="Your balance and transactions. A payment schedule and any quotations appear here once they are issued to you."
          actions={
            // Respondent feedback 2026-10-27 (item 19): a statement PDF, after confirming it's you.
            <ExportStatementButton
              customerName={currentUser.name}
              customerEmail={currentUser.email}
              balance={accountBalance}
              transactions={financialTransactions}
              schedules={paymentSchedules}
              exportedBy={currentUser.name}
            />
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center">
                <Banknote className="h-5 w-5 mr-2" />
                Current Balance
              </CardTitle>
            </CardHeader>
            <CardContent>
              {/* The customer's own ledger, and the surface where mono figures matter most to a
                  person rather than to the drawing: these seven rows are `justify-between`, so
                  every value already ends at the same right edge, and tabular digits are the only
                  thing missing before the amounts actually stack. The date is included on purpose
                  -- it sits in the same column and a proportional date breaks the run.
                  Financial data is read-only for clients (thesis constraint); this pass changes
                  only how the figures are drawn. */}
              <div className="figure text-3xl font-bold text-primary-ink mb-4">{formatPeso(clientBalance)}</div>
              <p className="text-muted-foreground mb-4">
                Available for property purchases and reservations
              </p>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span>Total Credits</span>
                  <span className="figure">{formatPeso(totalCredits)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Total Debits</span>
                  <span className="figure">{formatPeso(Math.abs(totalDebits))}</span>
                </div>
                <div className="flex justify-between">
                  <span>Reserved Amount</span>
                  <span className="figure">{formatPeso(accountBalance?.reservedAmount ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Total Due</span>
                  <span className="figure">{formatPeso(accountBalance?.totalDue ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Monthly Due</span>
                  <span className="figure">{formatPeso(accountBalance?.monthlyDue ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Next Payment Date</span>
                  <span className="figure">{formatDate(accountBalance?.nextPaymentDate ?? null)}</span>
                </div>
                {paymentScheduleStatusLabel ? (
                  <div className="flex justify-between items-center">
                    <span>Schedule Status</span>
                    <StatusMark hue={paymentScheduleStatusHue} label={paymentScheduleStatusLabel} />
                  </div>
                ) : null}
                <div className="flex justify-between border-t pt-2">
                  <span className="font-semibold">Total Available</span>
                  <span className="figure font-semibold">{formatPeso(availableBalance)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle>
                  {activePaymentSchedule ? 'Payment Schedule' : 'Recent Transactions'}
                </CardTitle>
                {paymentScheduleStatusLabel ? (
                  <StatusMark hue={paymentScheduleStatusHue} label={paymentScheduleStatusLabel} />
                ) : null}
              </div>
            </CardHeader>
            <CardContent>
              {activePaymentSchedule ? (
                <div className="space-y-3">
                  {paymentScheduleStatus === 'overdue' ? (
                    <Notice tone="error">
                      You have {overduePayments.length} overdue payment{overduePayments.length > 1 ? 's' : ''}.
                      {nextOutstandingPayment ? (
                        <>
                          {' '}The next unpaid installment was due on{' '}
                          <span className="figure">{formatDate(nextOutstandingPayment.dueDate)}</span>.
                        </>
                      ) : null}
                    </Notice>
                  ) : null}
                  <div>
                    <p className="font-medium">
                      {activePaymentSchedule.propertyName ?? 'Linked property payment schedule'}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {activePaymentSchedule.termMonths} months at {activePaymentSchedule.interestRate}% interest
                    </p>
                  </div>
                  {/* The amortization schedule -- the closest thing the customer has to the
                      numbered schedule the direction wants everywhere. Counts get `figure` too:
                      "Overdue Payments" is a quantity a person reads as data, not prose. */}
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>Monthly Amortization</span>
                      <span className="figure">{formatPeso(activePaymentSchedule.monthlyAmortization)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Total Amount Payable</span>
                      <span className="figure">{formatPeso(activePaymentSchedule.totalAmountPayable)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Amount Already Paid</span>
                      <span className="figure">{formatPeso(activePaymentSchedule.amountAlreadyPaid ?? 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Schedule Start</span>
                      <span className="figure">{formatDate(activePaymentSchedule.startDate)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Next Installment</span>
                      <span className="figure">{formatDate(nextOutstandingPayment?.dueDate ?? null)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Overdue Payments</span>
                      <span className="figure">{overduePayments.length}</span>
                    </div>
                  </div>
                  <div className="border-t pt-3">
                    <p className="text-sm font-medium mb-2">Recent Transactions</p>
                    <div className="space-y-2">
                      {customerTransactions.slice(0, 4).map((txn, idx) => (
                        <div key={`${txn.label}-${txn.date}-${idx}`} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="font-medium">{txn.label}</p>
                            <p className="text-xs text-muted-foreground"><span className="figure">{formatDate(txn.date)}</span></p>
                          </div>
                          {/* The sign is inside the mono run deliberately: a `+` and a `-` that
                              share the digits' advance width are what let a column of credits
                              and debits align on the peso sign rather than stagger by one glyph. */}
                          <span className={`figure ${txn.amount >= 0 ? 'text-foreground' : 'text-destructive'}`}>
                            {txn.amount >= 0 ? '+' : '-'}
                            {formatPeso(Math.abs(txn.amount))}
                          </span>
                        </div>
                      ))}
                      {customerTransactions.length === 0 ? (
                        <EmptyState compact icon={Receipt} title="No transactions yet." />
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {customerTransactions.map((txn, idx) => (
                    <div key={`${txn.label}-${txn.date}-${idx}`} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{txn.label}</p>
                        <p className="text-sm text-muted-foreground"><span className="figure">{formatDate(txn.date)}</span></p>
                      </div>
                      <span className={`figure ${txn.amount >= 0 ? "text-foreground" : "text-destructive"}`}>
                        {txn.amount >= 0 ? "+" : "-"}
                        {formatPeso(Math.abs(txn.amount))}
                      </span>
                    </div>
                  ))}
                  {customerTransactions.length === 0 ? (
                    <EmptyState compact icon={Receipt} title="No transactions yet." />
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {quotations.length > 0 ? (
          <Card className="mt-8">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Banknote className="h-5 w-5 mr-2" />
                Quotations
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {quotations.map((quotation) => {
                const expired = isQuotationExpired(quotation);
                const statusLabel = expired
                  ? 'Expired'
                  : quotation.status === 'sent'
                    ? 'Awaiting Your Response'
                    : quotation.status === 'accepted'
                      ? 'Accepted'
                      : 'Declined';
                return (
                  <div key={quotation.id} className="rounded-control border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{quotation.propertyName ?? 'Property quotation'}</p>
                      <DomainStatus domain="quotation" status={expired ? 'expired' : quotation.status} label={statusLabel} />
                    </div>
                    {/* The on-screen quotation. Kept in step with `QuotationPrintView`'s table
                        on purpose -- a customer who prints this should not see the figures
                        typeset one way on screen and another on paper. */}
                    <div className="mt-3 space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span>Total Price</span>
                        <span className="figure">{formatPeso(quotation.totalPrice)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Down Payment ({quotation.downPaymentPercentage}%)</span>
                        <span className="figure">{formatPeso(quotation.downPayment)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Estimated Monthly Amortization</span>
                        <span className="figure">{formatPeso(quotation.estimatedMonthlyAmortization)}</span>
                      </div>
                      <div className="flex justify-between">
                        {/* Q19: this value is the loan plus its interest (quotations.ts),
                            so it excludes the down payment and reads as a contradiction when
                            labelled "Total Payable" — it sits below the total price. Naming it
                            beside the amortization line above makes the exclusion self-evident. */}
                        <span>Estimated Total Amortization</span>
                        <span className="figure">{formatPeso(quotation.estimatedTotalPayable)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Valid Until</span>
                        <span className="figure">{formatDateTime(quotation.validUntil)}</span>
                      </div>
                      {quotation.notes ? (
                        <p className="text-xs text-muted-foreground">Note: {quotation.notes}</p>
                      ) : null}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {quotation.status === 'sent' && !expired ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() => handleQuotationResponse(quotation, 'accepted')}
                            disabled={respondingQuotationId === quotation.id}
                          >
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleQuotationResponse(quotation, 'declined')}
                            disabled={respondingQuotationId === quotation.id}
                          >
                            Decline
                          </Button>
                        </>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setQuotationToPrint(quotation)}
                      >
                        <Printer className="h-4 w-4 mr-1" />
                        Print / Save as PDF
                      </Button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}
        {quotationToPrint ? (
          <QuotationPrintView
            quotation={quotationToPrint}
            onDone={() => setQuotationToPrint(null)}
          />
        ) : null}
      </div>
    );
  }

    if (currentPage === 'inquiries') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Customer portal"
          title="My Inquiries"
          description="Questions Philip passed to our team, and their replies."
          // No "New inquiry" button (Bench, 2026-10-24, reverting Q87 M3): an inquiry is a question
          // Philip could not answer and forwarded (scope 4.3), never something started by hand.
        />
        <Card>
          <CardHeader>
            <CardTitle>Questions & Staff Responses</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingInquiries ? (
              <p className="text-muted-foreground">Loading your inquiries...</p>
            ) : myInquiries.length === 0 ? (
              <p className="text-muted-foreground">
                No inquiries yet. When Philip can&apos;t answer a question, he passes it to our team and it
                appears here with their reply.
              </p>
            ) : (
              <div className="space-y-4">
                {myInquiries.map((inquiry) => (
                  <div key={inquiry.id} className="rounded-surface border p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{inquiry.propertyName || 'General Inquiry'}</p>
                      <DomainStatus domain="inquiry" status={inquiry.status} />
                    </div>
                    {inquiry.date && (
                      <p className="mb-1 text-sm text-muted-foreground"><span className="figure">{formatDate(inquiry.date)}</span></p>
                    )}
                    {/* Q87 M4: this text is the summary Philip wrote for staff, so it reads in the
                        third person. Say whose words they are. */}
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Summary sent to our team
                    </p>
                    <p className="mb-3 text-sm">{inquiry.message}</p>
                    <RecordDates record={inquiry} />
                    {/* Team QA 2026-10-25: the replies, back and forth, one turn at a time. */}
                    <div className="mt-3">
                      <ReplyThread
                        kind="inquiries"
                        record={inquiry}
                        viewer="client"
                        author={{ id: currentUser.id, name: currentUser.name }}
                        legacyResponse={inquiry.response}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (currentPage === 'interiors') {
    return <ClientInteriorRequests userId={currentUser.id} />;
  }

  if (currentPage === 'documents') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Customer portal"
          title="My Documents"
          description="Request copies of contracts and financial documents, and track each request."
        />
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Request a Document Copy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Request a photocopy of a contract or financial document related to your purchase.
              Our accountant will review, approve, and let you know once it&apos;s ready.
            </p>
            <div>
              <label htmlFor="document-request-type" className="block text-sm font-medium mb-1">Document Type</label>
              <Select value={requestDocType} onValueChange={(v) => setRequestDocType(v as DocumentRequestType)}>
                <SelectTrigger id="document-request-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOCUMENT_REQUEST_TYPES.map((docType) => (
                    <SelectItem key={docType} value={docType}>
                      {docType}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label htmlFor="document-request-notes" className="block text-sm font-medium mb-1">{requestDocType === 'Other' ? 'Notes' : 'Notes (optional)'}</label>
              <textarea
                id="document-request-notes"
                className="w-full rounded-control border px-3 py-2"
                rows={3}
                placeholder="Which property/transaction this is for, or any other detail our accountant should know."
                value={requestDocNotes}
                maxLength={1000}
                onChange={(e) => setRequestDocNotes(e.target.value)}
              />
              <CharCount value={requestDocNotes} max={1000} />
            </div>
            <Button
              disabled={isSubmittingDocRequest}
              onClick={() => {
                const problem = documentRequestProblem(requestDocType, requestDocNotes, documentRequests);
                if (problem) {
                  toast.error(problem);
                  return;
                }
                void guardDocumentWrite('document-request', {
                  optimistic: () => setIsSubmittingDocRequest(true),
                  rollback: () => setIsSubmittingDocRequest(false),
                  errorMessage: 'Failed to send your request. Please try again.',
                  write: async () => {
                    await createDocumentRequest({
                      customerId: currentUser.id,
                      customerName: currentUser.name,
                      customerEmail: currentUser.email,
                      documentType: requestDocType,
                      notes: requestDocNotes.trim() || undefined,
                    });
                    setRequestDocNotes('');
                    toast.success('Document request sent to our accountant.');
                    setDocumentRequests(await fetchDocumentRequestsForUser(currentUser.id));
                    setIsSubmittingDocRequest(false);
                  },
                });
              }}
            >
              {isSubmittingDocRequest ? 'Sending...' : 'Send Request'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your Requests</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingDocumentRequests ? (
              <p className="text-muted-foreground">Loading your document requests...</p>
            ) : documentRequests.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No document requests yet."
                hint="Request a copy of a contract or financial document and it will appear here."
              />
            ) : (
              <div className="space-y-4">
                {documentRequests.map((req) => (
                  <div key={req.id} className="rounded-surface border p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{req.documentType}</p>
                      <DomainStatus
                        domain="request"
                        status={req.status}
                        label={customerDocumentStatusLabel(req.status)}
                      />
                    </div>
                    {req.notes ? <p className="mb-2 text-sm">{req.notes}</p> : null}
                    <RecordDates record={req} />
                    {req.status === 'requested' ? (
                      <ConfirmDestructive
                        trigger={
                          <Button size="sm" variant="outline" className="mb-2" disabled={isDocumentWritePending(req.id)}>
                            Cancel request
                          </Button>
                        }
                        title="Cancel this request?"
                        description={`The accounting team will be told you no longer need a copy of ${req.documentType}. You can request it again later.`}
                        confirmLabel="Cancel request"
                        cancelLabel="Go back"
                        onConfirm={() => {
                          void guardDocumentWrite(req.id, {
                            write: async () => {
                              await cancelDocumentRequest(req);
                              setDocumentRequests(await fetchDocumentRequestsForUser(currentUser.id));
                            },
                            errorMessage:
                              "Couldn't cancel that request. It may already have been approved — refresh to see its status.",
                          });
                        }}
                      />
                    ) : null}
                    {req.staffNote ? (
                      <div className="rounded-control border border-primary/20 bg-primary/5 p-3">
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary-ink">
                          Staff note
                        </p>
                        <p className="text-sm">{req.staffNote}</p>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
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
          eyebrow="Customer portal"
          title="My Appointments"
          description="Site visits and consultations you have requested, and staff responses to them."
          actions={
            <Button
              onClick={() => {
                setSelectedProperty(null);
                setSelectedPropertyId('none');
                setShowAppointmentForm(true);
                setIsFormCollapsed(false);
                setAppointmentType('Residential Consultation');
              }}
            >
              Schedule New Appointment
            </Button>
          }
        />

        {showAppointmentForm && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle>
                Schedule Appointment{selectedProperty ? ` - ${selectedProperty.name}` : ''}
              </CardTitle>
            </CardHeader>
            {!isFormCollapsed && (
            <CardContent className="pb-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="font-semibold mb-2">Property Details</h4>
                  {selectedProperty ? (
                    <>
                      <p className="text-muted-foreground mb-1">{selectedProperty.description}</p>
                      <p className="text-muted-foreground">Location: {selectedProperty.location}</p>
                      <p className="text-2xl font-bold text-primary-ink mt-2">
                        {formatPropertyPrice(selectedProperty)}
                      </p>
                    </>
                  ) : (
                    <p className="text-muted-foreground">
                      No specific property selected. This will be scheduled as a {appointmentType.toLowerCase()}.
                    </p>
                  )}
                  {selectedLot ? (
                    <div className="mt-3 space-y-1">
                      <p className="font-medium">{lotLabel(selectedLot)}</p>
                      <p className="text-muted-foreground">
                        {formatLotArea(selectedLot.areaSqm)} — Malolos Heights Estate, Malolos, Bulacan
                      </p>
                      <p className="text-xs text-muted-foreground">
                        A site visit to this parcel. Pricing is confirmed by Philstar, not through this
                        booking.
                      </p>
                    </div>
                  ) : (
                    <></>
                  )}
                </div>
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="appointment-date" className="block text-sm font-medium mb-1">Preferred Date</label>
                      <AppointmentDatePicker id="appointment-date" value={appointmentDate} onChange={setAppointmentDate} />
                      <p className="mt-1 text-xs text-muted-foreground">Weekdays only. Weekends and past days cannot be picked.</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1" id="appointment-time-label">
                        Preferred Time
                      </label>
                      {/* A picker, not a typed h:mm field (QA 2026-10-18). It sets the canonical time
                          through applyCanonicalTime, so the typed-field state the submit still reads
                          stays in step; a chatbot prefill off the half-hour list is kept as a choice. */}
                      <Select value={appointmentTime} onValueChange={applyCanonicalTime}>
                        <SelectTrigger id="appointment-time" aria-labelledby="appointment-time-label" className="w-full">
                          <SelectValue placeholder="Select a time" />
                        </SelectTrigger>
                        <SelectContent className="max-h-72">
                          {/* Team QA 2026-10-25: a time already gone today is not offered. */}
                          {appointmentTimeSlots(appointmentTime)
                            .filter((slot) => slot === appointmentTime || !appointmentDate || !appointmentSlotProblem(appointmentDate, slot))
                            .map((slot) => (
                            <SelectItem key={slot} value={slot}>
                              <span className="figure">{formatTimeSlot(slot)}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="mt-1 text-xs text-muted-foreground">Office hours, Monday to Friday 8:00 AM to 5:00 PM.</p>
                    </div>
                  </div>
                  {/*
                    Two steps instead of one flat list: pick who the appointment is with, and -- only
                    for a broker, who handles three different consultations -- which one.

                    `appointmentType` remains the single source of truth for what gets submitted, and
                    the role is DERIVED from it via `getDepartmentForType()` rather than held in a
                    second state slot, which could disagree with the value that actually reaches
                    Firestore after a prefill. The submitted `type` strings are unchanged.
                  */}
                  <div>
                    <label htmlFor="appointment-department" className="block text-sm font-medium mb-1">Appointment Type</label>
                    <Select
                      value={getDepartmentForType(appointmentType)}
                      onValueChange={(role) => {
                        if (role === 'accountant') {
                          setAppointmentType('Payment/Balance Consultation');
                          setSelectedProperty(null);
                          setSelectedPropertyId('none');
                          setSelectedLot(null);
                        } else if (role === 'marketing') {
                          setAppointmentType('Venues & Events Consultation');
                          // No property or lot on a venue consultation.
                          setSelectedProperty(null);
                          setSelectedPropertyId('none');
                          setSelectedLot(null);
                        } else if (getDepartmentForType(appointmentType) !== 'broker') {
                          // Only fall back when arriving from another role; re-selecting Broker must
                          // not discard a broker type the customer already chose.
                          setAppointmentType('Residential Consultation');
                        }
                      }}
                    >
                      <SelectTrigger id="appointment-department" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="accountant">Payment or balance question</SelectItem>
                        <SelectItem value="broker">Property viewing or purchase</SelectItem>
                        <SelectItem value="marketing">Venues and events</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {getDepartmentForType(appointmentType) === 'broker' && (
                    <div>
                      <label htmlFor="broker-consultation-type" className="block text-sm font-medium mb-1">Consultation Type</label>
                      <Select value={appointmentType} onValueChange={(v) => setAppointmentType(v as AppointmentRecord['type'])}>
                        <SelectTrigger id="broker-consultation-type" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {/* Picking an estate lot sets 'Viewing' (the visit IS the appointment); without
                              an item for it the trigger rendered blank (final review a7). */}
                          <SelectItem value="Viewing">Viewing (visit a property or lot)</SelectItem>
                          <SelectItem value="Residential Consultation">Residential Consultation</SelectItem>
                          <SelectItem value="Industrial Consultation">Industrial Consultation</SelectItem>
                          <SelectItem value="Commercial Consultation">Commercial Consultation</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {getDepartmentForType(appointmentType) === 'marketing' && (
                    <div>
                      <label htmlFor="venues-category" className="block text-sm font-medium mb-1">What is it for?</label>
                      <Select value={eventCategory} onValueChange={(v) => setEventCategory(v as EventCategory)}>
                        <SelectTrigger id="venues-category" className="w-full">
                          <SelectValue placeholder="Choose one" />
                        </SelectTrigger>
                        <SelectContent>
                          {EVENT_CATEGORIES.map((category) => (
                            <SelectItem key={category} value={category}>{EVENT_CATEGORY_LABELS[category]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {getDepartmentForType(appointmentType) !== 'marketing' && (
                  <div>
                    <label id="appointment-property-label" className="block text-sm font-medium mb-1">Property or lot (optional)</label>
                    {/* Team QA batch 6 (QF-2): a payment or balance question is not about a house. */}
                    {getDepartmentForType(appointmentType) === 'accountant' ? (
                      <p className="mb-1 text-xs text-muted-foreground">Not needed for a payment or balance question.</p>
                    ) : null}
                    <Popover open={propertyComboOpen} onOpenChange={setPropertyComboOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-labelledby="appointment-property-label"
                          aria-expanded={propertyComboOpen}
                          disabled={getDepartmentForType(appointmentType) === 'accountant'}
                          className="w-full justify-between font-normal"
                        >
                          {selectedLot
                            ? `${lotLabel(selectedLot)} — estate lot`
                            : selectedPropertyId === 'none'
                              ? 'No specific property (Consultation)'
                              : (properties.find((p) => p.id === selectedPropertyId)?.name ??
                                  'No specific property (Consultation)')}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                        <Command>
                          <CommandInput placeholder="Search by name, type (House and Lot, Lot Only) or lot..." />
                          <CommandEmpty>Nothing matches that search.</CommandEmpty>
                          <CommandList>
                            <CommandGroup>
                              <CommandItem
                                value="none no specific property consultation"
                                onSelect={() => {
                                  setSelectedPropertyId('none');
                                  setSelectedProperty(null);
                                  setSelectedLot(null);
                                  setPropertyComboOpen(false);
                                }}
                              >
                                <Check className={`mr-2 h-4 w-4 ${selectedPropertyId === 'none' ? 'opacity-100' : 'opacity-0'}`} />
                                No specific property (Consultation)
                              </CommandItem>
                              {/* Team QA 2026-10-25: a reserved or sold house is not offered; the one already
                                  chosen (a prefill) stays, so the field never shows a choice the list lacks. */}
                              {properties.filter((property) => property.status === 'Available' || property.id === selectedPropertyId).map((property) => (
                                <CommandItem
                                  key={property.id}
                                  value={`${property.name} ${property.location} ${property.type}`}
                                  onSelect={() => {
                                    setSelectedPropertyId(property.id);
                                    setSelectedProperty(property);
                                    setSelectedLot(null);
                                    // QF-2: choosing a house makes it a property viewing.
                                    setAppointmentType('Viewing');
                                    setPropertyComboOpen(false);
                                  }}
                                >
                                  <Check className={`mr-2 h-4 w-4 ${property.id === selectedPropertyId ? 'opacity-100' : 'opacity-0'}`} />
                                  <div>
                                    <p className="text-sm font-medium">{property.name}</p>
                                    <p className="text-xs text-muted-foreground">{property.type} — {property.location}</p>
                                  </div>
                                </CommandItem>
                              ))}
                            </CommandGroup>
                            {/* A second group rather than one flat list: a house design and a
                                bare parcel are different things to view, and mixing them would
                                imply the one-to-one relationship the data model says does not
                                exist. Only `available` parcels are offered. */}
                            {availableLots.length > 0 ? (
                              <CommandGroup heading="Available estate lots">
                                {availableLots.map((lot) => (
                                  <CommandItem
                                    key={lot.id}
                                    value={`${lotLabel(lot)} Malolos Heights Estate lot only estate lot`}
                                    onSelect={() => {
                                      setSelectedPropertyId('none');
                                      setSelectedProperty(null);
                                      setSelectedLot(lot);
                                      // A parcel has nothing to consult about yet -- the visit
                                      // IS the appointment. `'Viewing'` is already in the
                                      // cross-platform type union, so nothing else has to change.
                                      setAppointmentType('Viewing');
                                      setPropertyComboOpen(false);
                                    }}
                                  >
                                    <Check
                                      className={`mr-2 h-4 w-4 ${lot.id === selectedLot?.id ? 'opacity-100' : 'opacity-0'}`}
                                    />
                                    <div>
                                      <p className="text-sm font-medium">{lotLabel(lot)}</p>
                                      <p className="text-xs text-muted-foreground">
                                        {formatLotArea(lot.areaSqm)} — Malolos Heights Estate
                                      </p>
                                    </div>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            ) : null}
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>
                  )}
                  <div>
                    <label htmlFor="appointment-notes" className="block text-sm font-medium mb-1">Notes *</label>
                    <textarea
                      id="appointment-notes"
                      className="w-full rounded-control border px-3 py-2"
                      rows={3}
                      placeholder="I want to ask about payment options and parking availability."
                      value={appointmentNotes}
                      maxLength={1000}
                      onChange={(e) => setAppointmentNotes(e.target.value)}
                    />
                    <CharCount value={appointmentNotes} max={1000} />
                  </div>
                  <div>
                    <label htmlFor="appointment-contact" className="block text-sm font-medium mb-1">Contact Preference (optional)</label>
                    <input
                      id="appointment-contact"
                      type="text"
                      className="w-full rounded-control border bg-input-background px-3 py-2"
                      placeholder="0917 123 4567 or juan@example.com"
                      value={contactPreference}
                      maxLength={200}
                      onChange={(e) => setContactPreference(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => {
                        if (!appointmentDate) {
                          toast.error('Please select a date for the appointment.');
                          return;
                        }
                        // Strict on the manual path: an ambiguous entry is refused rather than
                        // guessed at, the same way the missing date above blocks instead of
                        // assuming today. The lenient `normalizeTimeValue()` still gates the
                        // chatbot's auto-submit path and is deliberately not reused here.
                        const resolvedTime = parseStrictTimeInput(appointmentTimeInput, appointmentIsPm);
                        if (!resolvedTime) {
                          toast.error('Please enter a valid time, e.g. 2:30.');
                          return;
                        }
                        if (!appointmentNotes.trim()) {
                          toast.error('Please add a note about what the appointment is for.');
                          return;
                        }
                        const venuesRequest = getDepartmentForType(appointmentType) === 'marketing';
                        if (venuesRequest && !eventCategory) {
                          toast.error('Please choose what the venues and events request is for.');
                          return;
                        }
                        createAppointment(
                          selectedProperty,
                          appointmentDate,
                          resolvedTime,
                          true,
                          appointmentType,
                          appointmentNotes || undefined,
                          contactPreference || undefined,
                          selectedLot,
                          venuesRequest && eventCategory ? eventCategory : undefined
                        );
                        setEventCategory('');
                      }}
                    >
                      Request Appointment
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSelectedProperty(null);
                        setSelectedPropertyId('none');
                        setSelectedLot(null);
                        setAppointmentNotes('');
                        setContactPreference('');
                        setAppointmentDate('');
                        applyCanonicalTime('10:00');
                        setAppointmentType('Residential Consultation');
                        setEventCategory('');
                        setIsFormCollapsed(true);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
            )}
            <div className="pb-4 flex justify-center">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setIsFormCollapsed((prev) => !prev)}
                className="px-4"
              >
                {isFormCollapsed ? 'Expand Form [v]' : 'Minimize Form [^]'}
              </Button>
            </div>
          </Card>
        )}

        <div className="space-y-4">
          {/* The sibling "Request updates" block below (then "Responses & Updates" / "No responses yet.") has always had an empty state and
              this list did not, so a customer with no appointments saw the page jump straight
              from the heading to "No responses yet." -- which reads as a broken page rather
              than an empty one. The dashboard tile already handled the same list, and
              Android has had both states since it shipped -- web was the outlier. The
              loading branch matters as much as the empty one: without it the first paint
              of a customer who DOES have appointments says they have none. */}
          {isLoadingAppointments && activeAppointments.length === 0 ? (
            <EmptyState compact icon={CalendarDays} title="Loading your appointments&hellip;" />
          ) : activeAppointments.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No appointments yet."
              hint="Use &ldquo;Schedule New Appointment&rdquo; above to book a site visit or a consultation."
            />
          ) : (
            activeAppointments.map((appointment) => (
            <Card key={appointment.id}>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{getPropertyLabel(appointment)}</h3>
                      <DomainStatus domain="appointment" status={appointment.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                      <Calendar className="h-4 w-4 mr-1" />
                      <span><span className="figure">{formatDate(appointment.date)}</span> at {formatAppointmentTime(appointment.time)}</span>
                      <Tag className="h-4 w-4 mr-1 sm:ml-4" aria-hidden="true" />
                      <span>{appointment.type}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Property: {getPropertyLabel(appointment)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Notes: {appointment.notes?.trim() ? appointment.notes : 'None'}
                    </p>
                    <RecordDates record={appointment} />
                    {appointment.contact && (
                      <p className="text-sm text-muted-foreground">Contact: {appointment.contact}</p>
                    )}
                    {appointment.responseNote && (
                      <p className="text-sm text-muted-foreground">Response: {appointment.responseNote}</p>
                    )}
                    {/* Team QA 2026-10-25: reply back and forth with the team, one turn at a time. */}
                    {appointment.persisted !== false ? (
                      <div className="pt-2">
                        <ReplyThread
                          kind="appointments"
                          record={appointment}
                          viewer="client"
                          author={{ id: currentUser.id, name: currentUser.name }}
                        />
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2 lg:flex-col lg:items-end">
                    {appointment.status === 'Pending' ? (
                      // Team QA 2026-10-25: a second confirmation before cancelling.
                      <ConfirmDestructive
                        trigger={<Button size="sm" variant="outline">Cancel Request</Button>}
                        title="Cancel this appointment request?"
                        description={`Your request for ${appointment.propertyName || 'a consultation'} on ${formatDate(appointment.date)} will be cancelled and our team will be told. You can book again later.`}
                        confirmLabel="Cancel request"
                        cancelLabel="Keep it"
                        onConfirm={async () => {
                          const cancelledStamp = new Date();
                          setAppointments((prev) =>
                            prev.map((a) =>
                              a.id === appointment.id
                                ? {
                                    ...a,
                                    status: 'Cancelled',
                                    responseNote: a.responseNote ?? 'Cancelled by you',
                                    cancelledAt: a.cancelledAt ?? cancelledStamp,
                                    updatedAt: cancelledStamp,
                                  }
                                : a
                            )
                          );
                          if (appointment.persisted !== false) {
                            try {
                              await cancelAppointment(appointment.id, { clientName: appointment.clientName, propertyName: appointment.propertyName });
                            } catch (error) {
                              console.error('Failed to cancel appointment', error);
                            }
                          }
                        }}
                      />
                    ) : (
                      <>
                        {appointment.status === 'Confirmed' && (
                          <div className="flex flex-col gap-2">
                            {/* These were the only two raw `alert()`s in `src/`, and the first
                                was a lie twice over: a button labelled "View Property" that did
                                not view the property, announcing "Property viewing completed!"
                                for a viewing that had not happened. It now does what it says.
                                The AR one keeps its message but as a toast, because AR on web is
                                out of scope (§14) and mobile really is the only place to do it. */}
                            {appointment.propertyId ? (
                              <Button
                                size="sm"
                                onClick={() => onNavigate(`property/${appointment.propertyId}`)}
                              >
                                <Eye className="h-4 w-4 mr-1" />
                                View Property
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                toast.info('Augmented reality viewing is available in the Philview mobile app.')
                              }
                            >
                              <Smartphone className="h-4 w-4 mr-1" />
                              AR View (Mobile)
                            </Button>
                          </div>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          title="Remove this from your appointments list"
                          onClick={() => {
                            setAppointments((prev) => prev.filter((a) => a.id !== appointment.id));
                            setRespondedAppointments((prev) => prev.filter((a) => a.id !== appointment.id));
                            if (appointment.persisted !== false) {
                              dismissAppointmentForClient(appointment.id).catch((error) => {
                                console.error('Failed to dismiss appointment', error);
                              });
                            }
                          }}
                        >
                          <X className="h-4 w-4 mr-1" aria-hidden="true" />
                          Dismiss
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
            ))
          )}
        </div>

        {/* Request updates (was "Responses & Updates", Q87 M9) */}
        <div className="mt-8 space-y-3" ref={responsesRef}>
          <h2 className="text-xl font-semibold">Request updates</h2>
          {respondedAppointments.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No updates yet."
              hint="Requests that were confirmed, completed or cancelled show up here."
            />
          ) : (
            respondedAppointments.map((appointment) => {
              const requestedAt = appointment.requestedAt ?? appointment.createdAt;
              const approvedAt = appointment.approvedAt;
              const cancelledAt = appointment.cancelledAt;
              const completedAt = appointment.completedAt;
              return (
                <Card key={`resp-${appointment.id}`}>
                  <CardContent className="p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">{getPropertyLabel(appointment)}</h3>
                          <DomainStatus domain="appointment" status={appointment.status} />
                        </div>
                        <p className="text-sm text-muted-foreground">
                          <span className="figure">{formatDate(appointment.date)}</span> at {formatAppointmentTime(appointment.time)} - {appointment.type}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Notes: {appointment.notes?.trim() ? appointment.notes : 'None'}
                        </p>
                        <div className="text-xs text-muted-foreground space-y-1">
                          <div>Requested: <span className="figure">{formatDateTime(requestedAt)}</span></div>
                          {appointment.status === 'Confirmed' ? (
                            <div>Approved: <span className="figure">{formatDateTime(approvedAt)}</span></div>
                          ) : null}
                          {isCancelledStatus(appointment.status) ? (
                            <div>Cancelled: <span className="figure">{formatDateTime(cancelledAt)}</span></div>
                          ) : null}
                          {appointment.status === 'Completed' ? (
                            <div>Completed: <span className="figure">{formatDateTime(completedAt)}</span></div>
                          ) : null}
                        </div>
                        {appointment.responseNote ? (
                          <p className="text-sm text-muted-foreground">Response: {appointment.responseNote}</p>
                        ) : null}
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="self-start lg:self-auto"
                        title="Remove this from your appointments list"
                        onClick={() => {
                          setRespondedAppointments((prev) => prev.filter((a) => a.id !== appointment.id));
                          setAppointments((prev) => prev.filter((a) => a.id !== appointment.id));
                          if (appointment.persisted !== false) {
                            dismissAppointmentForClient(appointment.id).catch((error) => {
                              console.error('Failed to dismiss appointment', error);
                            });
                          }
                        }}
                      >
                        <X className="h-4 w-4 mr-1" aria-hidden="true" />
                        Dismiss
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>
    );
  }

if (currentPage === 'company') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Customer portal"
          title="Company Information"
          description="About Philstar Marketing and Development Inc., and how to reach us."
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Card>
            <CardHeader>
              <CardTitle>About Philstar Development</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-muted-foreground">
                Philstar Marketing and Development Inc. has been developing sustainable and
                thriving communities since 1986. We specialize in residential, commercial, and
                industrial developments.
              </p>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span>Established</span>
                  <span>{COMPANY_FOUNDING_YEAR}</span>
                </div>
                {/* D7: "Projects Completed 50+" and "Happy Families 5,000+" stood here. Nobody could
                    confirm either, and PMDI cannot supply figures, so they are gone, not replaced. */}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Contact Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center">
                <MapPin className="h-4 w-4 mr-2 text-muted-foreground" />
                <span className="text-sm">{COMPANY_PRIMARY_OFFICE.addressLines.join(', ')}</span>
              </div>
              <div className="space-y-1">
                {COMPANY_PRIMARY_OFFICE.hotline ? (
                  <p className="text-sm">{COMPANY_PRIMARY_OFFICE.hotline}</p>
                ) : null}
                <p className="text-sm">Email: {COMPANY_EMAIL}</p>
              </div>
              <div className="pt-2">
                <Button size="sm" onClick={() => onNavigate('about')}>
                  Learn More
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (currentPage === 'wishlist') {
    // Joined against the FULL catalog, deliberately not `filteredProperties` -- the
    // Browse Properties search box must not silently hide saved rows on this page.
    const selection = selectWishlistProperties(wishlist, properties);
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Customer portal"
          title="Saved Properties"
          description="Properties and lots you have saved to come back to."
          actions={
            <Button variant="outline" onClick={() => onNavigate('properties')}>
              Browse Properties
            </Button>
          }
        />

        {/* Above the list and never replacing it: an error is extra information about
            the data, not a substitute for rows the customer can still act on. */}
        {wishlistError ? (
          <div className="mb-4 rounded-surface border border-border bg-card px-4 py-3 text-sm text-foreground">
            {wishlistError}
          </div>
        ) : null}

        {isLoadingWishlist || isLoadingProperties ? (
          <p className="text-muted-foreground">Loading saved properties...</p>
        ) : !hasLoadedProperties ? (
          <p role="alert" className="text-muted-foreground">Properties could not be loaded. Refresh to try again. Your saved items have not been removed.</p>
        ) : selection.properties.length === 0 && selection.missingCount === 0 && savedLotIds.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Heart className="h-10 w-10 mx-auto mb-4 text-muted-foreground" />
              <p className="text-muted-foreground">
                Nothing saved yet. Tap the heart on any property or lot to keep it here.
              </p>
              <Button className="mt-6" onClick={() => onNavigate('properties')}>
                Browse Properties
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {selection.missingCount > 0 ? (
              // Said out loud rather than swallowed. The customer saved these and they are
              // gone from the catalog; a shorter list with no explanation is the
              // "collapse a failure into nothing" shape.
              <p className="mb-4 text-sm text-muted-foreground">
                {selection.missingCount === 1
                  ? '1 saved property is no longer listed.'
                  : `${selection.missingCount} saved properties are no longer listed.`}
                {/* Failed catalogue reads must never be treated as delisted saved properties. */}
                {hasLoadedProperties ? (
                  <Button
                    variant="link"
                    className="h-auto p-0 ml-2"
                    onClick={() => void clearDelistedSaves(selection.missingIds)}
                  >
                    {selection.missingCount === 1 ? 'Remove it' : 'Remove them'}
                  </Button>
                ) : null}
              </p>
            ) : null}
            {selection.properties.length === 0 && selection.missingCount > 0 ? (
              <EmptyState
                icon={Heart}
                title="None of your saved properties is still listed"
                hint="Save a current listing and it will appear here."
                action={<Button onClick={() => onNavigate('properties')}>Browse Properties</Button>}
              />
            ) : null}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {selection.properties.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  isSaved
                  restricted={isListingRestricted(property, heldIds)}
                  onToggleSave={toggleWishlist}
                  onViewDetails={(p) => onNavigate(`property/${p.id}`)}
                  onScheduleViewing={() =>
                    onScheduleViewing ? onScheduleViewing(property.id) : onNavigate('appointments')
                  }
                />
              ))}
            </div>
            {/* Q87 L12: saved parcels, the same cards as Available Lots. */}
            {savedLotIds.length > 0 ? (
              <section className="mt-10" aria-label="Saved lots">
                <h2 className="mb-4 text-lg font-semibold">Saved lots</h2>
                <AvailableLotsView
                  onlySaved
                  listings={properties}
                  onOpenListing={(propertyId) => onNavigate(`property/${propertyId}`)}
                  savedLotIds={savedLotIds}
                  onToggleSaveLot={toggleSaveLot}
                />
              </section>
            ) : null}
          </>
        )}
      </div>
    );
  }

  if (currentPage === 'properties') {
    const hasFilters =
      propertyQuery.trim() !== '' ||
      propertyTypeFilter !== 'all' ||
      propertyStatusFilter !== 'all';
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Customer portal"
          title="Browse Properties"
          description="House designs and lots at Malolos Heights Estate, Malolos, Bulacan"
          actions={
            <Button variant="outline" onClick={() => onNavigate('wishlist')}>
              <Heart className="h-4 w-4 mr-2" />
              Saved{wishlist.length + savedLotIds.length > 0 ? ` (${wishlist.length + savedLotIds.length})` : ''}
            </Button>
          }
        />

        {hasFilters ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>Active filters:</span>
            {propertyQuery ? <Badge variant="secondary">{propertyQuery}</Badge> : null}
            {propertyTypeFilter !== 'all' ? <Badge variant="secondary">{propertyTypeFilter}</Badge> : null}
            {propertyStatusFilter !== 'all' ? <Badge variant="secondary">{propertyStatusFilter}</Badge> : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setPropertyQuery('');
                setPropertyTypeFilter('all');
                setPropertyStatusFilter('all');
              }}
            >
              Clear
            </Button>
          </div>
        ) : null}

        {/* View Mode Toggle */}
        <div className="mb-6 flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={viewMode === 'grid' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setViewMode('grid')}
              className={viewMode === 'grid' ? 'bg-primary hover:bg-primary/85' : ''}
            >
              <House className="h-4 w-4 mr-2" />
              Properties
            </Button>
            <Button
              variant={viewMode === 'map' ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                setFocusLot(null);
                setViewMode('map');
              }}
              className={viewMode === 'map' ? 'bg-primary hover:bg-primary/85' : ''}
            >
              <Map className="h-4 w-4 mr-2" />
              Map View
            </Button>
            <Button
              variant={viewMode === 'lots' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setViewMode('lots')}
              className={viewMode === 'lots' ? 'bg-primary hover:bg-primary/85' : ''}
            >
              <LandPlot className="h-4 w-4 mr-2" />
              Available Lots
            </Button>
          </div>
          
          {viewMode === 'lots' ? null : (
            <p className="text-sm text-muted-foreground">
              {isLoadingProperties ? 'Loading properties...' : `Showing ${filteredProperties.length} properties`}
            </p>
          )}
          {/* Q87 N4: the search and type/status filters existed only as something Philip could set. */}
          {viewMode === 'lots' ? null : (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Input
                type="search"
                aria-label="Search properties"
                placeholder="Search by name or feature"
                className="w-56"
                value={propertyQuery}
                onChange={(e) => setPropertyQuery(e.target.value)}
              />
              <Select value={propertySort} onValueChange={(v) => setPropertySort(v as PropertySort)}>
                <SelectTrigger aria-label="Sort properties" className="w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROPERTY_SORTS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Property Content */}
        {viewMode === 'lots' || (viewMode !== 'map' && isLotOnly(propertyTypeFilter)) ? (
          <AvailableLotsView
            listings={properties}
            onOpenListing={(propertyId) => onNavigate(`property/${propertyId}`)}
            savedLotIds={savedLotIds}
            onToggleSaveLot={toggleSaveLot}
            // Q87 N2: the map opens on the parcel the card belongs to, selected, with its panel.
            onViewOnPlan={(lot) => {
              setFocusLot(lot);
              setViewMode('map');
            }}
            // Enquire used to dump the customer on /client/inquiries, which is a READ-ONLY list
            // whose own empty state tells them to ask Philip -- and it discarded the parcel they
            // pressed it on. It now opens Philip with the lot already in the message.
            onEnquire={(lot) => {
              openPhilipChat(
                `I would like to inquire about ${lotLabel(lot)} in Malolos Heights Estate.`
              );
            }}
          />
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProperties.map((property) => (
              <PropertyCard
                key={property.id}
                property={property}
                restricted={isListingRestricted(property, heldIds)}
                compareSelected={compareIds.includes(property.id)}
                onToggleCompare={!isLoadingProperties && hasLoadedProperties ? handleToggleCompare : undefined}
                isSaved={isPropertySaved(wishlist, property.id)}
                onToggleSave={toggleWishlist}
                onViewDetails={(p) => onNavigate(`property/${p.id}`)}
                onScheduleViewing={() =>
                  onScheduleViewing ? onScheduleViewing(property.id) : onNavigate('appointments')
                }
              />
            ))}
          </div>
        ) : (
          <PropertyMapView
            properties={filteredProperties}
            onPropertySelect={(p) => onNavigate(`property/${p.id}`)}
            isRestricted={(p) => isListingRestricted(p, heldIds)}
            initialLot={focusLot}
          />
        )}
        <PropertyCompareBar
          selected={compareIds.map(id => properties.find(property => property.id === id))
            .filter((property): property is PropertyRecord => !!property && !isListingRestricted(property, heldIds))}
          onClear={() => setCompareIds([])}
          onRemove={id => setCompareIds(ids => ids.filter(selected => selected !== id))}
          onViewDetails={property => onNavigate(`property/${property.id}`)}
        />
      </div>
    );
  }

  // Default dashboard view
  const firstName = currentUser.name.trim().split(/\s+/)[0] || currentUser.name;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        eyebrow="Customer portal"
        title={`Welcome, ${firstName}.`}
        description="Your balance, recent appointments and featured properties at a glance."
      />

      {/* Mock defense 2026-10-21 (M20): the scope's §7.6 order -- scheduled viewings, account balance,
          active properties, upcoming payment dates, inquiries, featured properties. */}
      <div className="mb-10 stat-strip grid grid-cols-1 rounded-surface border border-border bg-card lg:grid-cols-5">
        <button
          type="button"
          onClick={() => scrollToSection(appointmentsRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Upcoming Appointments</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{upcomingAppointments.length}</p>
            <p className="text-xs text-muted-foreground">{describeUpcomingAppointments(upcomingAppointments)}</p>
          </div>
          <Calendar className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => scrollToSection(balanceRef)}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Account Balance</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{formatPeso(clientBalance)}</p>
            <p className="text-xs text-muted-foreground">Available for purchases</p>
          </div>
          <Banknote className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('myProperties')}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active Properties</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{myPropertiesView.owned.length}</p>
            <p className="text-xs text-muted-foreground">With a payment schedule</p>
          </div>
          <House className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inquiries')}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Inquiries</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{isLoadingInquiries ? '–' : myInquiries.filter((inquiry) => inquiry.status !== 'Resolved').length}</p>
            <p className="text-xs text-muted-foreground">
              {isLoadingInquiries ? 'Loading' : `Open, of ${myInquiries.length} in total`}
            </p>
          </div>
          <MessageSquare className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('wishlist')}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Saved Properties</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{isLoadingWishlist || isLoadingProperties ? '–' : selectWishlistProperties(wishlist, properties).properties.length}</p>
            <p className="text-xs text-muted-foreground">On your Saved list</p>
          </div>
          <Heart className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

      </div>

      <div className="grid grid-cols-1 gap-8">
        <div ref={appointmentsRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Recent Appointments</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {activeAppointments.slice(0, 3).map((appointment) => (
                  <div key={appointment.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    {/* Q87 L11: the row showed a date with no time and led nowhere. */}
                    <button
                      type="button"
                      className="text-left hover:underline"
                      onClick={() => onNavigate('appointments')}
                    >
                      <span className="block font-medium">{appointment.propertyName}</span>
                      <span className="block text-sm text-muted-foreground">
                        <span className="figure">{formatDate(appointment.date)}</span> at {formatAppointmentTime(appointment.time)}
                      </span>
                    </button>
                    {/* Was a tinted pill written in TOKENS (`bg-chart-4/10` + `text-chart-4` +
                        `border-chart-4/20`) -- the exact 10%-fill/20%-border shape Bench rejected,
                        spelled so `statusColors.test.ts`'s palette-step regex could not see it,
                        and only 2.7:1 in light mode. Same swatch the rest of the app uses. */}
                    <DomainStatus domain="appointment" status={appointment.status} />
                  </div>
                ))}
                {activeAppointments.length === 0 ? (
                  <EmptyState compact icon={CalendarDays} title="No appointments yet." />
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>

      <div ref={balanceRef} className="scroll-mt-24">
        <Card>
          <CardHeader>
            <CardTitle>Balance Overview</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2 text-sm text-muted-foreground">
              {/* Q87 L6: three figures and a link. Seven lines stood here, most of them PHP 0 for a
                  customer with no purchase, repeating the Balance page line for line. */}
              <div>Current Balance: {formatPeso(currentBalance)}</div>
              <div>Total Due: {formatPeso(accountBalance?.totalDue ?? 0)}</div>
              <div>Monthly Due: {formatPeso(accountBalance?.monthlyDue ?? 0)}</div>
              {paymentScheduleStatusLabel ? (
                <div className="flex items-center gap-2">
                  <span>Schedule Status:</span>
                  <StatusMark hue={paymentScheduleStatusHue} label={paymentScheduleStatusLabel} />
                </div>
              ) : null}
              {nextOutstandingPayment ? (
                <div>Next Installment: <span className="figure">{formatDate(nextOutstandingPayment.dueDate)}</span></div>
              ) : null}
              <Button variant="outline" size="sm" className="mt-2" onClick={() => onNavigate('balance')}>
                View full balance
              </Button>
            </div>
            <div>
              <p className="text-sm font-medium mb-2">
                {paymentScheduleStatus === 'overdue' ? 'Overdue Payment Summary' : 'Recent Transactions'}
              </p>
              <div className="space-y-2 text-sm text-muted-foreground">
                {paymentScheduleStatus === 'overdue' ? (
                  <>
                    <div>Overdue Payments: {overduePayments.length}</div>
                    <div>Total Due: {formatPeso(accountBalance?.totalDue ?? 0)}</div>
                    <div>Monthly Due: {formatPeso(accountBalance?.monthlyDue ?? 0)}</div>
                    {nextOutstandingPayment ? (
                      <div>Oldest Unpaid Due Date: <span className="figure">{formatDate(nextOutstandingPayment.dueDate)}</span></div>
                    ) : null}
                  </>
                ) : customerTransactions.length > 0 ? (
                  customerTransactions.slice(0, 3).map((tx, index) => (
                    <div key={`${tx.label}-${index}`} className="flex justify-between">
                      <span>{tx.label}</span>
                      <span>{formatPeso(Math.abs(tx.amount))}</span>
                    </div>
                  ))
                ) : (
                  <EmptyState compact icon={Receipt} title="No transactions yet." />
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

        <div ref={propertiesRef} className="scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle>Featured Properties</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Was a name + location + "View" row. The same three properties are drawn as real
                  cards on Browse Properties two clicks away, and a text row here made the
                  dashboard look like a different product than the page it links to -- with no
                  photo, no price, no status and no way to save or book without opening each one.
                  Same PropertyCard, same props as the browse grid, so the two cannot drift. */}
              {properties.length === 0 ? (
                <EmptyState icon={Building2} title="No properties available." />
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {properties.slice(0, 3).map((property) => (
                    <PropertyCard
                      key={property.id}
                      property={property}
                      restricted={isListingRestricted(property, heldIds)}
                      isSaved={isPropertySaved(wishlist, property.id)}
                      onToggleSave={toggleWishlist}
                      onViewDetails={(p) => onNavigate(`property/${p.id}`)}
                      onScheduleViewing={() =>
                        onScheduleViewing ? onScheduleViewing(property.id) : onNavigate('appointments')
                      }
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}


