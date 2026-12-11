'use client';
import { TransferMenu } from '@/components/TransferMenu';
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { FileInput } from '../FileInput';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../ui/sheet';
import { Textarea } from '../ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { FileDown, Users, Banknote, Building, Plus, Edit, Save, Trash2, MessageSquare, User as UserIcon, Check, ChevronsUpDown, Bell, Search, Receipt, CalendarClock, FileSpreadsheet, Images, SearchX, Box, FileText } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { ExpandableList } from '../ExpandableList';
import { PageHeader } from '../PageHeader';
import { formatDate } from '@/lib/dateFormat';
import { ConfirmDestructive } from '../ConfirmDestructive';
import { useGuardedWrite } from '@/lib/useGuardedWrite';
import { PropertyStatus } from '../PropertyStatus';
import { DomainStatus } from '../DomainStatus';
import { PurchaseProgressDialog } from '../PurchaseProgressDialog';
import { HistoryPanel } from '../HistoryPanel';
import { dismissInquiryForStaff } from '@/lib/inquiries';
import { dismissAppointmentForStaff } from '@/lib/appointments';
import { dateOf, newestFirst } from '@/lib/newestFirst';
import { RecordDates } from '../RecordDates';
import { PropertySummary } from '../PropertySummary';
import { PHONE_DIGITS, typePhoneNumber } from '@/lib/phoneNumber';
import { pageOf } from '@/lib/paging';
import { Pager } from '../Pager';
import { AddLotDialog } from '@/components/AddLotDialog';
import { FurnitureModelDialog } from '@/components/FurnitureModelDialog';
import { SchedulePaymentDialog, type SchedulePaymentInput } from '@/components/SchedulePaymentDialog';
import { ScheduleTransferDialog, type TransferCustomer } from '@/components/ScheduleTransferDialog';
import { downPaymentPercent, remainingToPay } from '@/lib/downPayment';
import { TRANSACTION_DESCRIPTION_MAX, transactionAmountProblem } from '@/lib/transactionInput';
import { PaymentPlanPreview } from '@/components/PaymentPlanPreview';
import { describeHolder, findListingHolder, howToFree, isOfferableTo, type ListingHolder } from '@/lib/listingHolder';
import { currentDuePeriod, schedulePaymentLabel } from '@/lib/schedulePeriod';
import { typePersonName } from '@/lib/personName';
import { dismissDocumentRequestForStaff } from '@/lib/documentRequests';
import { takeNotificationFocus } from '@/lib/notificationFocus';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '../ui/command';
import { DashboardEmptyState } from '../ui/dashboard-empty-state';
import { GoogleMap } from '@react-google-maps/api';
import { AdvancedMarker } from '../ui/advanced-marker';
import { Client } from '../data/mockData';
import { fetchProperties, invalidatePropertiesCache, type PropertyRecord } from '@/lib/properties';
import { addDoc, collection, deleteDoc, deleteField, doc, setDoc, updateDoc, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db, getStorageClient } from '@/lib/firebaseClient';
import { normalizePropertyModel } from '@/lib/normalizePropertyModel';
import { arVariantLabel, propertyArVariantKeys } from '@/lib/propertyArModels';
import { fetchInquiries, sendInquiryResponse, inquiryResponseFeedback, REPLY_KEEPS_OPEN, type InquiryRecord } from '@/lib/inquiries';
import { ReplyThread, useThreadState } from '@/components/ReplyThread';
import { canReply } from '@/lib/replyThreads';
import { DocumentRequestNoteHistory } from '@/components/DocumentRequestNoteHistory';
import {
  mapDocumentRequestDoc,
  respondToDocumentRequest,
  type DocumentRequestRecord,
} from '@/lib/documentRequests';
import { updateAppointmentStatus, formatAppointmentTime, type AppointmentRecord } from '@/lib/appointments';
import { createNotification, createNotificationsForRole } from '@/lib/notifications';
import { tallyAccounts } from '@/lib/recentActivity';
import { formatCurrency, currencySymbol } from '@/lib/currency';
import { lotListingProblem, positiveFinite } from '@/lib/propertyPricing';
import { useMoneyFormatter } from '@/lib/moneyVisibility';
import { ExportAllStatementsButton, ExportStatementButton } from '../ExportStatementButton';
import { buildStatement } from '@/lib/statement';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { validateUploadFile } from '@/lib/uploadLimits';
import { propertyPhotoEdits, removePropertyPhoto, isPropertyPhotoPlaceholder } from '@/lib/propertyPhotoEdits';
import { ACCOUNT_TEXT_MAX_LENGTH } from '@/lib/accountFieldLimits';
import { withoutDownloadToken } from '@/lib/modelPreview';
import {
  getFurnitureScaleProfile,
  getPropertyModelScaleProfile,
  type ArScaleProfile,
} from '@/lib/arModelSizing';
import {
  GOOGLE_MAPS_API_KEY,
  GOOGLE_MAPS_MAP_ID,
  MALOLOS_HEIGHTS_CENTER,
  usePhilviewGoogleMapsLoader,
} from '@/lib/googleMapsLoader';
import { geocodeAddress, reverseGeocode } from '@/lib/geocoding';
import { SitePlanOverlay } from '@/components/SitePlanOverlay';
import { centroid, formatLotArea, lotLabel, toLatLng } from '@/lib/lotGeometry';
import { listingRows } from '@/lib/propertyReport';
import { PropertyReportDialog } from '@/components/PropertyReportDialog';
import { LOT_PLAN_BOUNDS, LOT_PLAN_ESTATE_BOUNDS } from '@/lib/lotPlanGeoref';
import { LOT_STATUSES, deleteLot, lotDeleteBlock, lotTotalPrice, subscribeToLots, updateLotStatus, type Lot, type LotStatus } from '@/lib/lots';
import { PropertyMapView } from '@/components/PropertyMapView';
import { useRouter } from 'next/navigation';
import { getPathForPage } from '@/lib/appRoutes';
import {
  DEFAULT_PROPERTY_TYPE,
  MALOLOS_HEIGHTS_LOCATION,
  PROPERTY_TYPES,
} from '@/lib/propertyTypes';
import type { User } from '@/types/user';
import { AnalyticsSection, CategoryBars, TrendLine, CurrencyTrend } from '@/components/DashboardCharts';
import { countBy, monthlyTrend, monthlyTotal, STATUS_ORDER } from '@/lib/dashboardAnalytics';
import { propertyStatusHue } from '@/lib/statusColors';
import {
  createFinancialTransaction,
  createPaymentSchedule,
  ensureAccountBalanceRecord,
  generateTransactionReferenceNumber,
  mapAccountBalanceDoc,
  mapFinancialTransactionDoc,
  mapPaymentScheduleDoc,
  recalculatePaymentScheduleRecord,
  type AccountBalanceRecord,
  type FinancialPaymentMethod,
  type FinancialTransactionRecord,
  type FinancialTransactionStatus,
  type FinancialTransactionType,
  type PaymentScheduleRecord,
} from '@/lib/financial';
import { accountsRequest, syncArchivedSignIn } from '@/lib/accountsClient';
import { appointmentDayReached } from '@/lib/appointmentTime';
import {
  createQuotation,
  mapQuotationDoc,
  isQuotationExpired,
  buildScheduleInputFromQuotation,
  type QuotationRecord,
} from '@/lib/quotations';
import { carryOutOwnSubmission, subscribeToMySubmissions } from '@/lib/pendingApprovals';
import { visibleSubmissions } from '@/lib/submissionStatus';
import { SubmittedForApproval } from '@/components/SubmittedForApproval';
import { ContactOriginNote } from '@/components/ContactOriginNote';
import { isScheduleOverdue } from '@/lib/scheduleOverdue';
import { resolvePropertyImage } from '@/lib/propertyImages';
import type { PendingApproval } from '@/types/pendingApproval';

interface AccountantDashboardProps {
  currentPage: string;
  currentUser: User;
}

const FURNITURE_PAGE_SIZE = 10;
const LIST_PAGE_SIZE = 10;
const SCHEDULE_PAGE_SIZE = 3;

const FIELD_CLASS =
  'bg-background border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 text-foreground';
const SECTION_HEADER_TITLE_CLASS = 'text-base font-semibold text-foreground sm:text-lg';
const MAP_CONTAINER_STYLE: React.CSSProperties = { width: '100%', height: '100%' };
// Was 14.8449, 120.8109 — Malolos, but ~5.9 km west of the estate, and a different origin
// again from the browse map's. One estate, one constant; see `googleMapsLoader.ts`.
const DEFAULT_PICKER_CENTER = MALOLOS_HEIGHTS_CENTER;

/**
 * Where the create-property pin starts: the centre of the estate as drawn, not the raw map centre.
 *
 * These differ by a few metres, and this one is the honest answer to "which lot is this?" because it
 * is derived from the same bounds the site plan and the lot polygons are drawn from.
 */
const ESTATE_PICKER_CENTER = {
  lat: (LOT_PLAN_ESTATE_BOUNDS.north + LOT_PLAN_ESTATE_BOUNDS.south) / 2,
  lng: (LOT_PLAN_ESTATE_BOUNDS.east + LOT_PLAN_ESTATE_BOUNDS.west) / 2,
};

/**
 * Zoom the picker opens at.
 *
 * It used to open at 12 with no site plan and no satellite, so placing a property meant dragging a
 * pin over a blank road map and guessing. 18 puts individual parcels at a clickable size — the
 * whole point of the change is that staff click the lot instead of aiming at a coordinate.
 */
const ESTATE_PICKER_ZOOM = 18;

function CurrencyInput({
  id,
  value,
  onChange,
  placeholder,
  className,
}: {
  id?: string;
  value: string;
  onChange: (raw: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const digitsOnly = (value ?? '').replace(/[^0-9]/g, '');
  const formatted = digitsOnly ? Number(digitsOnly).toLocaleString('en-PH') : '';
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
        {currencySymbol()}
      </span>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        value={formatted}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ''))}
        placeholder={placeholder}
        className={`pl-7 ${className ?? ''}`}
      />
    </div>
  );
}
type ClientTransaction = { label: string; amount: number; date: string; type: 'credit' | 'debit' };
type LocalClient = Client & {
  contact?: string;
  transactions?: ClientTransaction[];
  credits?: number;
  debits?: number;
  available?: number;
  archived?: boolean;
  /** Sort key only: when the account was made (createdAt, else joinDate, else the epoch so it sorts last). */
  createdAt?: Date;
};
type EditableClient = Omit<LocalClient, 'balance' | 'credits' | 'debits' | 'available'> & {
  balance: string;
  credits?: string;
  debits?: string;
  available?: string;
};
type FurnitureRecord = {
  id: string;
  /** Every catalogue item carries one; without it thirty "Lamp" rows are indistinguishable (QA 2026-10-13). */
  name?: string;
  category: string;
  price: number;
  status: 'Available' | 'Reserved' | 'Sold';
  modelUrl?: string;
  glbUrl?: string;
  scaleProfile?: ArScaleProfile;
  createdAt?: string;
  updatedAt?: string;
};
type EditableFurniture = {
  category: string;
  priceInput: string;
  status: FurnitureRecord['status'];
  modelUrl?: string;
  glbUrl?: string;
  scaleProfile?: ArScaleProfile;
};
type ClientWorkspaceTab = 'overview' | 'records' | 'transactions' | 'schedules' | 'actions';
type ClientQuickAction = 'transaction' | 'schedule' | 'client' | 'quotation';
// Team QA batch 6 (QF-12, Bench: "merge into fewer tabs"): five tabs became three. Overview's watchlist
// now heads Customers, and Schedules sits under Transactions on Money; the old values still route there.
const CLIENT_WORKSPACE_TABS: Array<{ value: ClientWorkspaceTab; label: string }> = [
  { value: 'records', label: 'Customers' },
  { value: 'transactions', label: 'Money' },
  { value: 'actions', label: 'Quick Actions' },
];
const workspaceTabShown = (tab: ClientWorkspaceTab): ClientWorkspaceTab =>
  tab === 'overview' ? 'records' : tab === 'schedules' ? 'transactions' : tab;
// QF-5a: the map's "Assign a customer" goes Properties -> Customers, and that navigation remounts this
// dashboard, so state set before it is lost. The house is handed over here and taken once on arrival.
let pendingReservationPropertyId: string | null = null;
const CLIENT_QUICK_ACTIONS: Array<{
  value: ClientQuickAction;
  title: string;
  description: string;
}> = [
  {
    value: 'transaction',
    title: 'Record Financial Transaction',
    description: 'Log payments, reservations, refunds, and manual adjustments.',
  },
  {
    value: 'schedule',
    title: 'Create Payment Schedule',
    description: 'Set up installment terms, interest, and payment start dates.',
  },
  {
    value: 'quotation',
    title: 'Issue Price Quotation',
    description: 'Send a non-binding price and financing estimate for a property.',
  },
  {
    value: 'client',
    title: 'Create New Customer',
    description: 'Register a customer profile and capture starting financial details.',
  },
];

const getCurrentDateInputValue = () => new Date().toISOString().split('T')[0];

const createEmptyClientForm = () => ({
  name: '',
  email: '',
  phone: '',
  balance: '',
  credits: '',
  debits: '',
  available: '',
  contact: '',
});

/** The listing details the create form calls "Property Details (optional)": [field, label, decimals?]. */
const PROPERTY_DETAIL_NUMBER_FIELDS = [
  ['bedrooms', 'Bedrooms', false],
  ['bathrooms', 'Bathrooms', false],
  ['parkingSlots', 'Parking Slots', false],
  ['floorArea', 'Floor Area (sqm)', true],
  ['lotArea', 'Lot Area (sqm)', true],
] as const;
const PROPERTY_DETAIL_TEXT_FIELDS = [
  ['developer', 'Developer'],
  ['completionYear', 'Completion Year'],
  ['videoUrl', 'Video Tour URL (YouTube)'],
  ['paymentScheme', 'Payment Scheme'],
] as const;

const createEmptyTransactionForm = (clientId = '') => ({
  clientId,
  propertyId: 'none',
  description: '',
  amount: '',
  recordedDate: getCurrentDateInputValue(),
  type: 'payment' as FinancialTransactionType,
  paymentMethod: 'cash' as FinancialPaymentMethod,
  referenceNumber: generateTransactionReferenceNumber(),
});

const createEmptyScheduleForm = (clientId = '') => ({
  clientId,
  propertyId: '',
  downPaymentAmount: '',
  interestRate: '5',
  termMonths: '60',
  startDate: getCurrentDateInputValue(),
});

const createEmptyQuotationForm = (clientId = '') => ({
  clientId,
  propertyId: '',
  downPaymentAmount: '',
  interestRate: '5',
  termMonths: '60',
  notes: '',
});

/** Which team an inquiry went to, for a customer's history; no department is the broker's (older records). */
const DEPARTMENT_LABEL: Record<NonNullable<InquiryRecord['department']>, string> = {
  broker: 'Broker',
  accountant: 'Accounting',
  marketing: 'Marketing',
};

export function AccountantDashboard({ currentPage, currentUser }: AccountantDashboardProps) {
  const [clients, setClients] = useState<LocalClient[]>([]);
  const customerTally = useMemo(() => tallyAccounts(clients), [clients]);
  // Property Management opened straight into two long create forms above the lists they add to
  // (2026-09-26 UI audit). The lists lead now; each form opens from its own button.
  const [showAddProperty, setShowAddProperty] = useState(false);
  const [showAddFurniture, setShowAddFurniture] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [clientWorkspaceTab, setClientWorkspaceTab] = useState<ClientWorkspaceTab>('overview');
  const [activeQuickAction, setActiveQuickAction] = useState<ClientQuickAction>('transaction');
  const [activeClientId, setActiveClientId] = useState('');
  const [isClientDetailSheetOpen, setIsClientDetailSheetOpen] = useState(false);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [isLoadingProperties, setIsLoadingProperties] = useState(false);
  const [furnitures, setFurnitures] = useState<FurnitureRecord[]>([]);
  const [furnitureSearch, setFurnitureSearch] = useState('');
  const [furniturePage, setFurniturePage] = useState(1);
  const [viewingFurniture, setViewingFurniture] = useState<FurnitureRecord | null>(null);
  const [accountBalances, setAccountBalances] = useState<AccountBalanceRecord[]>([]);
  const [financialTransactions, setFinancialTransactions] = useState<FinancialTransactionRecord[]>([]);
  const [paymentSchedules, setPaymentSchedules] = useState<PaymentScheduleRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  // ONE dashboard-overview search (distinct from clientSearch/transactionSearch, which stay
  // scoped to their own tab inside the Customer Workspace below -- those are single-purpose,
  // one-tab-visible-at-a-time searches, not the "search for each thing separately" pattern this
  // one replaces on the overview's four preview cards).
  const [dashboardSearch, setDashboardSearch] = useState('');
  const [dashboardSearchFilter, setDashboardSearchFilter] = useState<
    'all' | 'clients' | 'transactions' | 'schedules'
  >('all');
  const [arModelFiles, setArModelFiles] = useState<Record<string, File | null>>({});
  const [modelInputKey, setModelInputKey] = useState(0);
  const [imageInputKey, setImageInputKey] = useState(0);
  const [propertyImageFile, setPropertyImageFile] = useState<File | null>(null);
  const [propertyImagePreviewUrl, setPropertyImagePreviewUrl] = useState<string>('');
  const [galleryInputKey, setGalleryInputKey] = useState(0);
  const [propertyGalleryFiles, setPropertyGalleryFiles] = useState<File[]>([]);
  const [propertyGalleryPreviewUrls, setPropertyGalleryPreviewUrls] = useState<string[]>([]);
  // B72: the create form has always had gallery upload; the edit form never grew one, so an
  // existing property could never gain more photos after creation -- every real property in
  // production has exactly one image as a result. These new files are ADDED to whatever `images`
  // the property already has, never replacing it, since re-selecting a subset in a `multiple`
  // file input is not a safe signal that the rest should be deleted.
  const [editingGalleryInputKey, setEditingGalleryInputKey] = useState(0);
  const [editingGalleryFiles, setEditingGalleryFiles] = useState<File[]>([]);
  // Replacement 3D models chosen in the property edit row, keyed by slot (`whole`, `floor_1`, ...).
  const [editingArModelFiles, setEditingArModelFiles] = useState<Record<string, File | null>>({});
  const [isSavingPropertyEdits, setIsSavingPropertyEdits] = useState(false);
  const propertyEditInFlight = React.useRef(false);
  const [editingGalleryPreviewUrls, setEditingGalleryPreviewUrls] = useState<string[]>([]);
  const [isUploadingModel, setIsUploadingModel] = useState(false);
  const [furnitureModelFile, setFurnitureModelFile] = useState<File | null>(null);
  const [furnitureModelInputKey, setFurnitureModelInputKey] = useState(0);
  const [isUploadingFurniture, setIsUploadingFurniture] = useState(false);
  const [editingFurniture, setEditingFurniture] = useState<string | null>(null);
  const [editingFurnitureData, setEditingFurnitureData] = useState<EditableFurniture | null>(null);
  const [editingFurnitureModelFile, setEditingFurnitureModelFile] = useState<File | null>(null);
  const [editingFurnitureModelInputKey, setEditingFurnitureModelInputKey] = useState(0);
  const [isSavingFurnitureEdit, setIsSavingFurnitureEdit] = useState(false);
  const pickerMapRef = React.useRef<google.maps.Map | null>(null);
  const [mapCenter, setMapCenter] = useState(ESTATE_PICKER_CENTER);
  // Which parcel the picker has highlighted, and how far it is zoomed — the site plan collapses to
  // a badge below `ESTATE_DETAIL_MIN_ZOOM`, so the overlay needs the live value, not a constant.
  const [pickerLotId, setPickerLotId] = useState<string | null>(null);
  const [pickerZoom, setPickerZoom] = useState<number>(ESTATE_PICKER_ZOOM);
  const [editingClient, setEditingClient] = useState<string | null>(null);
  const [editingProperty, setEditingProperty] = useState<string | null>(null);
  const [editingPropertyData, setEditingPropertyData] = useState<(PropertyRecord & { priceInput?: string; mapInput?: string; featuresCsv?: string }) | null>(null);
  const [editingMapCenter, setEditingMapCenter] = useState(DEFAULT_PICKER_CENTER);
  const [hasEditingPointSelection, setHasEditingPointSelection] = useState(false);
  const [editingClientData, setEditingClientData] = useState<EditableClient | null>(null);
  const [isSavingClientDetails, setIsSavingClientDetails] = useState(false);
  const [sendingReminderFor, setSendingReminderFor] = useState<string | null>(null);
  const [newClientData, setNewClientData] = useState(createEmptyClientForm);
  const [transactionForm, setTransactionForm] = useState(createEmptyTransactionForm);
  const [transactionSearch, setTransactionSearch] = useState('');
  const [transactionTypeFilter, setTransactionTypeFilter] = useState<'all' | FinancialTransactionType>('all');
  const [transactionStatusFilter, setTransactionStatusFilter] = useState<'all' | FinancialTransactionStatus>('all');
  const [isRecordingTransaction, setIsRecordingTransaction] = useState(false);
  const [scheduleForm, setScheduleForm] = useState(createEmptyScheduleForm);
  const [quotationForm, setQuotationForm] = useState(createEmptyQuotationForm);
  const [isCreatingQuotation, setIsCreatingQuotation] = useState(false);
  const [quotErrors, setQuotErrors] = useState<Record<string, string>>({});
  const [quotClientOpen, setQuotClientOpen] = useState(false);
  const [quotations, setQuotations] = useState<QuotationRecord[]>([]);
  const [mySubmissions, setMySubmissions] = useState<PendingApproval[]>([]);
  const [convertingQuotationId, setConvertingQuotationId] = useState<string | null>(null);
  const [scheduleSearch, setScheduleSearch] = useState('');
  const [showOnlyOverdueSchedules, setShowOnlyOverdueSchedules] = useState(false);
  const [isCreatingSchedule, setIsCreatingSchedule] = useState(false);
  const [recalculatingScheduleId, setRecalculatingScheduleId] = useState<string | null>(null);
  // QA #22: the purchase whose progress steps the accountant is editing (one dialog for the page).
  const [progressTarget, setProgressTarget] = useState<{ customerId: string; customerName: string; propertyId: string; propertyName: string } | null>(null);
  const [recalcDialogOpen, setRecalcDialogOpen] = useState(false);
  const [recalcTarget, setRecalcTarget] = useState<PaymentScheduleRecord | null>(null);
  const [recalcForm, setRecalcForm] = useState({ interestRate: '', termMonths: '', startDate: '' });
  // Team QA batch 6 (QF-7): the long lists page ten at a time, like the furniture table.
  const [transactionsPage, setTransactionsPage] = useState(1);
  const [schedulesPage, setSchedulesPage] = useState(1);
  const [clientsPage, setClientsPage] = useState(1);
  const [propertiesPage, setPropertiesPage] = useState(1);
  // QF-5: the Properties & Lots map on the accountant's Properties page.
  const [showPropertyMap, setShowPropertyMap] = useState(false);
  const [addingLot, setAddingLot] = useState(false);
  const [lots, setLots] = useState<Lot[]>([]);
  const [reportOpen, setReportOpen] = useState(false);
  useEffect(() => {
    if (currentPage !== 'properties') return undefined;
    return subscribeToLots(setLots);
  }, [currentPage]);
  // QF-11 (Bench: void + re-record): the row being voided, why, and whether it is re-recorded after.
  const [voidTarget, setVoidTarget] = useState<FinancialTransactionRecord | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidThenEdit, setVoidThenEdit] = useState(false);
  const [isVoiding, setIsVoiding] = useState(false);
  const router = useRouter();
  const [furnitureCategory, setFurnitureCategory] = useState('all');
  const [furnitureStatus, setFurnitureStatus] = useState('all');
  const [txClientOpen, setTxClientOpen] = useState(false);
  const [schedClientOpen, setSchedClientOpen] = useState(false);
  const [txErrors, setTxErrors] = useState<Record<string, string>>({});
  const [schedErrors, setSchedErrors] = useState<Record<string, string>>({});
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [newPropertyData, setNewPropertyData] = useState({
    name: '',
    location: MALOLOS_HEIGHTS_LOCATION,
    type: DEFAULT_PROPERTY_TYPE as string,
    status: 'Available',
    stories: '1',
    price: '',
    description: '',
    featuresCsv: '',
    lat: String(ESTATE_PICKER_CENTER.lat),
    lng: String(ESTATE_PICKER_CENTER.lng),
    mapInput: '',
    resolvedAddress: '',
    mapUrl: '',
    // Extended detail fields
    bedrooms: '',
    bathrooms: '',
    parkingSlots: '',
    floorArea: '',
    lotArea: '',
    completionYear: '',
    developer: '',
    videoUrl: '',
    paymentScheme: '',
    tagsCsv: '',
  });
  const [newFurnitureData, setNewFurnitureData] = useState({
    category: '',
    price: '',
    status: 'Available' as FurnitureRecord['status'],
  });
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  // Every department's inquiries, for one customer's history (scope 8.3); `inquiries` stays financial-only.
  const [allInquiries, setAllInquiries] = useState<InquiryRecord[]>([]);
  const [selectedInquiry, setSelectedInquiry] = useState<InquiryRecord | null>(null);
  // Team QA 2026-10-25: replies take turns; after a staff reply the customer answers first.
  const staffMustWait = !canReply('inquiries', 'staff', useThreadState('inquiries', selectedInquiry?.id).nextReplyBy);
  const [responseText, setResponseText] = useState('');
  const [documentRequests, setDocumentRequests] = useState<DocumentRequestRecord[]>([]);
  const [docRequestStaffNotes, setDocRequestStaffNotes] = useState<Record<string, string>>({});
  const [isResolvingAddress, setIsResolvingAddress] = useState(false);
  const { isLoaded: isMapLoaded, loadError: mapLoadError } = usePhilviewGoogleMapsLoader();
  const clientsRef = React.useRef<HTMLDivElement | null>(null);
  const balancesRef = React.useRef<HTMLDivElement | null>(null);
  const propertiesRef = React.useRef<HTMLDivElement | null>(null);
  const unitsRef = React.useRef<HTMLDivElement | null>(null);
  const availableUnitsRef = React.useRef<HTMLDivElement | null>(null);
  const propertySummaryRef = React.useRef<HTMLDivElement | null>(null);

  const toEditableClient = React.useCallback(
    (client: LocalClient): EditableClient => ({
      ...client,
      balance: String(client.balance ?? ''),
      credits: String(client.credits ?? ''),
      debits: String(client.debits ?? ''),
      available: String(client.available ?? ''),
    }),
    []
  );

  const loadProperties = React.useCallback(async () => {
    setIsLoadingProperties(true);
    try {
      const data = await fetchProperties();
      setProperties(data);
    } catch (error) {
      console.error('Failed to load properties from Firestore', error);
      toast.error('Properties could not be loaded. Please refresh and try again.');
    } finally {
      setIsLoadingProperties(false);
    }
  }, []);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  useEffect(() => {
    if (!propertyImageFile) {
      setPropertyImagePreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(propertyImageFile);
    setPropertyImagePreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [propertyImageFile]);

  useEffect(() => {
    if (propertyGalleryFiles.length === 0) {
      setPropertyGalleryPreviewUrls([]);
      return;
    }
    const urls = propertyGalleryFiles.map((file) => URL.createObjectURL(file));
    setPropertyGalleryPreviewUrls(urls);
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [propertyGalleryFiles]);

  useEffect(() => {
    if (editingGalleryFiles.length === 0) {
      setEditingGalleryPreviewUrls([]);
      return;
    }
    const urls = editingGalleryFiles.map((file) => URL.createObjectURL(file));
    setEditingGalleryPreviewUrls(urls);
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [editingGalleryFiles]);

  useEffect(() => {
    const lat = Number(newPropertyData.lat.trim());
    const lng = Number(newPropertyData.lng.trim());
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    setMapCenter({ lat, lng });
  }, [newPropertyData.lat, newPropertyData.lng]);

  // Load clients from Firestore (realtime)
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      const dedup = new Map<string, LocalClient>();
      snap.docs.forEach((d) => {
        const data = d.data({ serverTimestamps: 'estimate' }) as Partial<LocalClient & { archived?: boolean; role?: string; isDemo?: boolean }>;
        const roleVal = (data as { role?: string }).role;
        if (roleVal && roleVal !== 'client') return; // only customers; allow missing role as legacy
        const transactions: ClientTransaction[] = Array.isArray(data.transactions)
          ? (data.transactions as ClientTransaction[])
          : [];
        const creditsField = (data as { credits?: number }).credits;
        const creditsCalc = typeof creditsField === 'number'
          ? creditsField
          : transactions.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
        const debitsField = (data as { debits?: number }).debits;
        const debitsCalc = typeof debitsField === 'number'
          ? debitsField
          : transactions.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
        const balanceVal = typeof data.balance === 'number' ? data.balance : 0;
        dedup.set(d.id, {
          id: d.id,
          name: data.name ?? 'Unnamed',
          email: data.email ?? '',
          phone: data.phone ?? '',
          balance: balanceVal,
          credits: creditsCalc,
          debits: debitsCalc,
          available:
            typeof (data as { available?: number }).available === 'number'
              ? (data as { available?: number }).available
              : balanceVal + creditsCalc + debitsCalc,
          status: data.archived ? 'Archived' : 'Active',
          joinDate: data.joinDate ?? new Date().toISOString().split('T')[0],
          createdAt: dateOf((data as { createdAt?: unknown }).createdAt) ?? dateOf(data.joinDate) ?? new Date(0),
          contact: data.contact,
          transactions,
          archived: data.archived ?? false,
        });
      });
      setClients(newestFirst(Array.from(dedup.values())));
    }, (err) => {
      console.error('Failed to load customers', err);
      setClients([]);
    });
    return () => unsub();
  }, []);

  // Load inquiries (realtime)
  useEffect(() => {
    // Ask Firestore for the accountant's department only; the filter below stays as a second guard.
    const unsub = onSnapshot(query(collection(db, 'inquiries'), where('department', '==', 'accountant')), (snap) => {
      const loaded = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' }) as Partial<InquiryRecord>;
        return {
          id: d.id,
          clientName: data.clientName ?? '',
          clientEmail: data.clientEmail ?? '',
          propertyId: data.propertyId ?? '',
          propertyName: data.propertyName ?? '',
          message: data.message ?? '',
          date: data.date ?? '',
          status: (data.status as InquiryRecord['status']) ?? 'New',
          response: data.response,
          userId: data.userId,
          department: (data as { department?: InquiryRecord['department'] }).department,
          // Post-defense 2026-11-09: without these the queue had nothing to sort on and showed doc-id order.
          createdAt: dateOf((data as { createdAt?: unknown }).createdAt),
        };
      });
      // Accountant sees only financial inquiries
      setInquiries(newestFirst(loaded.filter((i) => i.department === 'accountant')));
      setAllInquiries(newestFirst(loaded));
    }, (err) => {
      console.error('Failed to load inquiries', err);
      void fetchInquiries().then(setInquiries).catch(() => setInquiries([]));
    });
    return () => unsub();
  }, []);

  // Load document requests (realtime)
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'documentRequests'), (snap) => {
      const loaded = snap.docs
        .map(mapDocumentRequestDoc)
        .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
      setDocumentRequests(loaded);
    }, (err) => {
      console.error('Failed to load document requests', err);
      setDocumentRequests([]);
    });
    return () => unsub();
  }, []);

  // Load appointments (realtime) - for Payment/Balance consultations
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'appointments'), (snap) => {
      const loaded = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' }) as Partial<AppointmentRecord>;
        return {
          id: d.id,
          userId: (data as { userId?: string }).userId ?? '',
          clientName: data.clientName ?? '',
          clientEmail: data.clientEmail ?? '',
          propertyId: data.propertyId ?? '',
          propertyName: data.propertyName ?? '',
          date: data.date ?? '',
          time: data.time ?? '',
          status: (data.status as AppointmentRecord['status']) ?? 'Pending',
          type: (data.type as AppointmentRecord['type']) ?? 'Residential Consultation',
          department: (data as { department?: AppointmentRecord['department'] }).department,
          notes: (data as { notes?: string }).notes,
          contact: (data as { contact?: string }).contact,
          responseNote: data.responseNote,
          persisted: true,
          // Post-defense 2026-11-09: kept so the queue sorts by when the request was made, not by its visit date.
          createdAt: dateOf((data as { createdAt?: unknown }).createdAt),
          requestedAt: dateOf((data as { requestedAt?: unknown }).requestedAt),
          updatedAt: dateOf((data as { updatedAt?: unknown }).updatedAt),
        } as AppointmentRecord;
      });
      setAppointments(newestFirst(loaded));
    }, (err) => {
      console.error('Failed to load appointments', err);
      setAppointments([]);
    });
    return () => unsub();
  }, []);

  // Load furnitures (realtime)
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'furnitures'), (snap) => {
      const loaded = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' }) as Partial<FurnitureRecord>;
        return {
          id: d.id,
          name: typeof data.name === 'string' && data.name.trim() ? data.name : undefined,
          category: data.category ?? '',
          price: Number(data.price ?? 0),
          status: (data.status as FurnitureRecord['status']) ?? 'Available',
          modelUrl: typeof data.modelUrl === 'string' ? data.modelUrl : undefined,
          glbUrl: typeof data.glbUrl === 'string' ? data.glbUrl : undefined,
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
        } as FurnitureRecord;
      });
      loaded.sort((a, b) => {
        const aTime = Date.parse(a.updatedAt ?? a.createdAt ?? '');
        const bTime = Date.parse(b.updatedAt ?? b.createdAt ?? '');
        return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
      });
      setFurnitures(loaded);
    }, (err) => {
      console.error('Failed to load furnitures', err);
      setFurnitures([]);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'accountBalances'), (snap) => {
      setAccountBalances(snap.docs.map(mapAccountBalanceDoc));
    }, (error) => {
      console.error('Failed to load account balances', error);
      setAccountBalances([]);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'transactions'), (snap) => {
      const loaded = snap.docs.map(mapFinancialTransactionDoc);
      // Newest CREATED first (Bench, post-defense 2026-11-09), not last modified.
      setFinancialTransactions(newestFirst(loaded));
    }, (error) => {
      console.error('Failed to load financial transactions', error);
      setFinancialTransactions([]);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'paymentSchedules'), (snap) => {
      const loaded = snap.docs.map(mapPaymentScheduleDoc);
      // Newest CREATED first (Bench, post-defense 2026-11-09), not last modified.
      setPaymentSchedules(newestFirst(loaded));
    }, (error) => {
      console.error('Failed to load payment schedules', error);
      setPaymentSchedules([]);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    return subscribeToMySubmissions(currentUser.id, setMySubmissions, (error) => {
      console.error('Failed to load submitted approvals', error);
      setMySubmissions([]);
    });
  }, [currentUser.id]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'quotations'), (snap) => {
      const loaded = snap.docs.map(mapQuotationDoc);
      // Newest CREATED first (Bench, post-defense 2026-11-09), not last modified.
      setQuotations(newestFirst(loaded));
    }, (error) => {
      console.error('Failed to load quotations', error);
      setQuotations([]);
    });
    return () => unsub();
  }, []);

  const startEditingProperty = (property: PropertyRecord) => {
    setEditingProperty(property.id);
    setEditingMapCenter(DEFAULT_PICKER_CENTER);
    setHasEditingPointSelection(false);
    setEditingGalleryFiles([]);
    setEditingGalleryInputKey((key) => key + 1);
    setEditingArModelFiles({});
    setEditingPropertyData({
      ...property,
      priceInput: String(property.price),
      mapInput: '',
      mapAddress: '',
      featuresCsv: (property.features ?? []).join(', '),
    });
  };

  const savePropertyEdits = async () => {
    if (!editingProperty || !editingPropertyData || propertyEditInFlight.current) return;
    const original = properties.find((property) => property.id === editingProperty);
    if (original && (original.type !== editingPropertyData.type || original.lotArea !== editingPropertyData.lotArea)) {
      const problem = lotListingProblem(editingPropertyData);
      if (problem) { toast.error(problem); return; }
    }

    // Team QA 2026-10-27 (QC-11): a house a customer still holds cannot be hand-set Available; that is
    // how houses showed Available while every new record on them was refused.
    const holder = findListingHolder(editingProperty, null, paymentSchedules, financialTransactions);
    if (holder && editingPropertyData.status === 'Available') {
      toast.error(`${describeHolder(holder)} It cannot be set Available. ${howToFree(holder)}`);
      return;
    }
    const enteredPrice =
      typeof editingPropertyData.priceInput === 'string'
        ? Number(editingPropertyData.priceInput || 0)
        : editingPropertyData.price;
    const autoLotPrice = editingPropertyData.type === 'Lot Only'
      && (original?.priceBasis != null || !positiveFinite(original?.price))
      && enteredPrice === original?.price && positiveFinite(editingPropertyData.lotArea);
    const parcelRate = lots.find((lot) => lot.propertyId === editingProperty)?.pricePerSqm;
    const priceVal = autoLotPrice ? lotTotalPrice({ areaSqm: editingPropertyData.lotArea!, pricePerSqm: positiveFinite(parcelRate) ? parcelRate : null })! : enteredPrice;
    const nextPriceBasis = positiveFinite(parcelRate) ? 'parcel-rate' as const : 'lot-area-estimate' as const;
    const coordinatesLat = Number(editingPropertyData.coordinates?.lat ?? 0);
    const coordinatesLng = Number(editingPropertyData.coordinates?.lng ?? 0);
    const locationValue =
      editingPropertyData.location?.trim() ||
      editingPropertyData.mapAddress?.trim() ||
      editingPropertyData.mapInput?.trim() ||
      '';
    const resolvedAddressValue = editingPropertyData.mapAddress?.trim() || locationValue;
    const googleMapsUrlValue =
      editingPropertyData.googleMapsUrl?.trim() ||
      (Number.isFinite(coordinatesLat) && Number.isFinite(coordinatesLng)
        ? `https://www.google.com/maps?q=${coordinatesLat},${coordinatesLng}`
        : '');
    const featuresValue =
      typeof editingPropertyData.featuresCsv === 'string'
        ? editingPropertyData.featuresCsv.split(',').map((f) => f.trim()).filter(Boolean)
        : editingPropertyData.features;
    // Validate the full batch before uploading anything. A later invalid file must not leave partial uploads.
    for (const file of editingGalleryFiles) {
      const error = validateUploadFile(file, 'image', 'gallery image');
      if (error) { toast.error(error); return; }
    }
    const modelReplacements = Object.entries(editingArModelFiles).filter((entry): entry is [string, File] => !!entry[1]);
    for (const [key, file] of modelReplacements) {
      const modelError = file.name.toLowerCase().endsWith('.glb')
        ? validateUploadFile(file, 'model', `${arVariantLabel(key)} model`)
        : 'Only .glb files are supported for 3D models.';
      if (modelError) {
        toast.error(modelError);
        return;
      }
    }
    propertyEditInFlight.current = true;
    setIsSavingPropertyEdits(true);
    try {
      const newGalleryUrls: string[] = [];
      for (let i = 0; i < editingGalleryFiles.length; i += 1) {
        const file = editingGalleryFiles[i];
        const contentType = file.type || 'image/jpeg';
        const ext = (() => {
          const typeLower = contentType.toLowerCase();
          if (typeLower.includes('png')) return '.png';
          if (typeLower.includes('webp')) return '.webp';
          if (typeLower.includes('gif')) return '.gif';
          return '.jpg';
        })();
        // Timestamped rather than index-based (unlike the create form's `gallery/${i}`), because
        // this can run against a property that already has gallery files at those same indices --
        // an index-based path would silently overwrite an existing photo instead of adding one.
        const storagePath = `properties/${editingProperty}/gallery/${Date.now()}-${i}${ext}`;
        const storageRef = ref(await getStorageClient(), storagePath);
        await uploadBytes(storageRef, file, { contentType });
        newGalleryUrls.push(await getDownloadURL(storageRef));
      }
      const photoWrites = propertyPhotoEdits(editingPropertyData, newGalleryUrls);
      const propertyStories = Math.max(1, Math.floor(Number(editingPropertyData.stories ?? 1) || 1));
      // Team QA 2026-10-19: replace a slot's model (e.g. Floor 1's file uploaded as Floor 2). Each
      // upload gets a new object name, so no viewer keeps serving the old file from a cache.
      const replacedArModels: Record<string, { url: string; label: string }> = {};
      if (modelReplacements.length > 0) {
        for (const [key, file] of modelReplacements) {
            // B68 + B87, as in New Property: normalise materials, never publish the download token.
            const normalized = await normalizePropertyModel(file);
            const storageRef = ref(await getStorageClient(), `properties/${editingProperty}/ar/${key}-${Date.now()}.glb`);
            await uploadBytes(storageRef, normalized.data ?? file, { contentType: 'model/gltf-binary' });
            replacedArModels[key] = { url: withoutDownloadToken(await getDownloadURL(storageRef)), label: arVariantLabel(key) };
        }
      }
      const arModelsValue =
        editingPropertyData.arModels || modelReplacements.length > 0
          ? { ...(editingPropertyData.arModels ?? {}), ...replacedArModels }
          : undefined;
      const wholeReplacementUrl = replacedArModels.whole?.url;
      const scaledArModels = arModelsValue
        ? Object.fromEntries(
            Object.entries(arModelsValue).map(([variantKey, model]) => [
              variantKey,
              {
                ...model,
                scaleProfile: getPropertyModelScaleProfile({
                  propertyType: editingPropertyData.type,
                  stories: propertyStories,
                  variantKey,
                }),
              },
            ])
          )
        : undefined;
      const payload = {
        name: editingPropertyData.name,
        location: locationValue,
        type: editingPropertyData.type,
        status: editingPropertyData.status,
        price: Number.isFinite(priceVal) ? priceVal : 0,
        ...(autoLotPrice ? { priceBasis: nextPriceBasis } : enteredPrice !== original?.price ? { priceBasis: undefined } : {}),
        coordinates: {
          lat: Number.isFinite(coordinatesLat) ? coordinatesLat : 0,
          lng: Number.isFinite(coordinatesLng) ? coordinatesLng : 0,
        },
        mapAddress: resolvedAddressValue,
        mapInput: (editingPropertyData.mapInput ?? '').trim(),
        googleMapsUrl: googleMapsUrlValue,
        features: featuresValue,
        ...photoWrites,
        ...(scaledArModels ? { arModels: scaledArModels } : {}),
        ...(wholeReplacementUrl ? { arModelUrl: wholeReplacementUrl, modelUrl: wholeReplacementUrl, glbUrl: wholeReplacementUrl } : {}),
        updatedAt: new Date().toISOString(),
      };
      // QF-6: the optional details; a field cleared in the form is removed from the record.
      const details = Object.fromEntries(
        [...PROPERTY_DETAIL_NUMBER_FIELDS, ...PROPERTY_DETAIL_TEXT_FIELDS].map(([key]) => {
          const value = editingPropertyData[key];
          return [key, typeof value === 'string' ? value.trim() || undefined : value];
        })
      );
      const detailWrites = Object.fromEntries(Object.entries(details).map(([key, value]) => [key, value ?? deleteField()]));
      await updateDoc(doc(db, 'properties', editingProperty), { ...payload, ...detailWrites, ...(!autoLotPrice && enteredPrice !== original?.price ? { priceBasis: deleteField() } : {}) });
      invalidatePropertiesCache();
      setProperties((prev) =>
        prev.map((p) => (p.id === editingProperty ? { ...p, ...payload, ...details } : p))
      );
      setEditingProperty(null);
      setEditingPropertyData(null);
      setHasEditingPointSelection(false);
      setEditingGalleryFiles([]);
      setEditingGalleryInputKey((key) => key + 1);
      setEditingArModelFiles({});
      toast.success('Property changes saved.');
    } catch (error) {
      console.error('Failed to save property changes', error);
      toast.error('Could not save the property. Your changes are still here. Please try again.');
    } finally {
      propertyEditInFlight.current = false;
      setIsSavingPropertyEdits(false);
    }
  };

  // Respondent feedback 2026-10-27 (item 10): amounts follow the header's eye switch, hidden by default.
  const formatPeso = useMoneyFormatter();
  const totalAvailableBalance = clients.reduce(
    (sum, client) => sum + (client.available ?? client.balance),
    0
  );
  const totalCredits = clients.reduce((sum, client) => sum + (client.credits ?? 0), 0);
  const totalDebits = clients.reduce((sum, client) => sum + Math.abs(client.debits ?? 0), 0);
  const totalReservedAmount = accountBalances.reduce((sum, balance) => sum + (balance.reservedAmount ?? 0), 0);
  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    if (ref.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  const selectedMapPoint = React.useMemo(() => {
    const lat = Number(newPropertyData.lat.trim());
    const lng = Number(newPropertyData.lng.trim());
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  }, [newPropertyData.lat, newPropertyData.lng]);
  const selectedEditingMapPoint = React.useMemo(() => {
    const lat = Number(editingPropertyData?.coordinates?.lat);
    const lng = Number(editingPropertyData?.coordinates?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    // Team QA batch 6 (QF-5): the saved position shows as soon as the form opens; (0, 0) means none.
    if (!hasEditingPointSelection && lat === 0 && lng === 0) return null;
    return { lat, lng };
  }, [editingPropertyData, hasEditingPointSelection]);

  const parseCoordinatesFromMapInput = (value: string): { lat: number; lng: number } | null => {
    const raw = value.trim();
    if (!raw) return null;

    const direct = raw.match(/(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/);
    if (direct) {
      const lat = Number(direct[1]);
      const lng = Number(direct[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { lat, lng };
      }
    }

    const atCoords = raw.match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
    if (atCoords) {
      const lat = Number(atCoords[1]);
      const lng = Number(atCoords[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { lat, lng };
      }
    }

    const dCoords = raw.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
    if (dCoords) {
      const lat = Number(dCoords[1]);
      const lng = Number(dCoords[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { lat, lng };
      }
    }

    try {
      const parsed = new URL(raw);
      const q = parsed.searchParams.get('q') || parsed.searchParams.get('query') || parsed.searchParams.get('ll');
      if (q) {
        const qMatch = q.match(/(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/);
        if (qMatch) {
          const lat = Number(qMatch[1]);
          const lng = Number(qMatch[2]);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            return { lat, lng };
          }
        }
      }
    } catch {
      // Non-URL input can still be a place string; ignore parse errors.
    }

    return null;
  };

  // `geocodeAddress` / `reverseGeocode` now live in `src/lib/geocoding.ts` — see the import at the
  // top of this file. They moved because they are external API calls (DEVELOPER_GUIDE.md's Data Access rule
  // keeps those out of components) and because nothing in a `.tsx` is reachable by the unit suite,
  // which runs with no jsdom. The forward lookup is now restricted to the Philippines; without that
  // restriction "San Jose", "Santa Cruz" and "San Fernando" resolved to California and Spain.

  const applyMapPoint = (lat: number, lng: number, mapInput?: string) => {
    const mapUrl = `https://www.google.com/maps?q=${lat},${lng}`;
    setMapCenter({ lat, lng });
    setNewPropertyData((prev) => ({
      ...prev,
      lat: lat.toFixed(6),
      lng: lng.toFixed(6),
      mapUrl,
      mapInput: mapInput ?? prev.mapInput,
    }));
  };

  const applyResolvedMapDetails = (
    lat: number,
    lng: number,
    address: string,
    mapInput?: string
  ) => {
    applyMapPoint(lat, lng, mapInput);
    setNewPropertyData((prev) => ({
      ...prev,
      resolvedAddress: address || prev.resolvedAddress,
      location: prev.location || address || prev.location,
    }));
  };

  const resolveFromMapInput = async () => {
    const raw = newPropertyData.mapInput.trim();
    if (!raw) {
      toast.error('Enter a Google Maps link or address first.');
      return;
    }
    setIsResolvingAddress(true);
    try {
      const parsedCoordinates = parseCoordinatesFromMapInput(raw);
      if (parsedCoordinates) {
        applyMapPoint(parsedCoordinates.lat, parsedCoordinates.lng, raw);
        const address = await reverseGeocode(parsedCoordinates.lat, parsedCoordinates.lng);
        applyResolvedMapDetails(parsedCoordinates.lat, parsedCoordinates.lng, address, raw);
        return;
      }

      const result = await geocodeAddress(raw);
      if (!result) {
        toast.error('Address not found. Please try a more specific address or a Google Maps link.');
        return;
      }
      applyResolvedMapDetails(result.lat, result.lng, result.address, raw);
    } catch (error) {
      console.error('Failed to resolve map input', error);
      toast.error('Could not resolve this map input right now. Try again.');
    } finally {
      setIsResolvingAddress(false);
    }
  };

  const resolveFromPoint = async (lat: number, lng: number) => {
    applyMapPoint(lat, lng);
    setIsResolvingAddress(true);
    try {
      const address = await reverseGeocode(lat, lng);
      applyResolvedMapDetails(lat, lng, address);
    } catch (error) {
      console.error('Failed to resolve pinpoint coordinates', error);
    } finally {
      setIsResolvingAddress(false);
    }
  };

  /**
   * Clicking a parcel on the site plan fills the listing from that lot's own record.
   *
   * This is the point of showing the plan in the picker at all (Bench: "pinpointed at the plots
   * available in the site plan... so I don't have to drag around the cursor"). Everything set here
   * comes from the `lots/` document — nothing is invented — and every field stays editable
   * afterwards, so this is a head start rather than a lock.
   *
   * `resolveFromPoint` is still called so the Resolved Address field fills as it would for a manual
   * click. It cannot clobber the Location written here: `applyResolvedMapDetails` only writes
   * Location when it is **empty** (`prev.location || address`), and it never is by this point.
   */
  const applyLotSelection = async (lot: Lot | null) => {
    setPickerLotId(lot ? lot.id : null);
    if (!lot) return;
    const point = toLatLng(centroid(lot.shape), LOT_PLAN_BOUNDS);
    const total = lotTotalPrice(lot);
    setNewPropertyData((prev) => ({
      ...prev,
      location: `${lotLabel(lot)}, ${MALOLOS_HEIGHTS_LOCATION}`,
      lotArea: lot.areaSqm != null ? String(lot.areaSqm) : prev.lotArea,
      price: total != null ? String(Math.round(total)) : prev.price,
    }));
    await resolveFromPoint(point.lat, point.lng);
  };

  const handleMapClick = async (event: google.maps.MapMouseEvent) => {
    if (!event.latLng) return;
    const lat = event.latLng.lat();
    const lng = event.latLng.lng();
    await resolveFromPoint(lat, lng);
  };

  const handleMarkerDragEnd = async (event: google.maps.MapMouseEvent) => {
    if (!event.latLng) return;
    const lat = event.latLng.lat();
    const lng = event.latLng.lng();
    await resolveFromPoint(lat, lng);
  };

  const applyEditingMapPoint = (lat: number, lng: number, mapInput?: string) => {
    setHasEditingPointSelection(true);
    setEditingMapCenter({ lat, lng });
    const mapUrl = `https://www.google.com/maps?q=${lat},${lng}`;
    setEditingPropertyData((prev) =>
      prev
        ? {
            ...prev,
            coordinates: { lat, lng },
            googleMapsUrl: mapUrl,
            mapInput: mapInput ?? prev.mapInput,
          }
        : prev
    );
  };

  const applyResolvedEditingMapDetails = (
    lat: number,
    lng: number,
    address: string,
    mapInput?: string
  ) => {
    applyEditingMapPoint(lat, lng, mapInput);
    setEditingPropertyData((prev) =>
      prev
        ? {
            ...prev,
            mapAddress: address || prev.mapAddress,
            location: prev.location || address || prev.location,
          }
        : prev
    );
  };

  const resolveEditingFromMapInput = async () => {
    const raw = (editingPropertyData?.mapInput ?? '').trim();
    if (!raw) {
      toast.error('Enter a Google Maps link or address first.');
      return;
    }
    setIsResolvingAddress(true);
    try {
      const parsedCoordinates = parseCoordinatesFromMapInput(raw);
      if (parsedCoordinates) {
        applyEditingMapPoint(parsedCoordinates.lat, parsedCoordinates.lng, raw);
        const address = await reverseGeocode(parsedCoordinates.lat, parsedCoordinates.lng);
        applyResolvedEditingMapDetails(parsedCoordinates.lat, parsedCoordinates.lng, address, raw);
        return;
      }

      const result = await geocodeAddress(raw);
      if (!result) {
        toast.error('Address not found. Please try a more specific address or a Google Maps link.');
        return;
      }
      applyResolvedEditingMapDetails(result.lat, result.lng, result.address, raw);
    } catch (error) {
      console.error('Failed to resolve edit map input', error);
      toast.error('Could not resolve this map input right now. Try again.');
    } finally {
      setIsResolvingAddress(false);
    }
  };

  const resolveEditingFromPoint = async (lat: number, lng: number) => {
    applyEditingMapPoint(lat, lng);
    setIsResolvingAddress(true);
    try {
      const address = await reverseGeocode(lat, lng);
      applyResolvedEditingMapDetails(lat, lng, address);
    } catch (error) {
      console.error('Failed to resolve edit map point', error);
    } finally {
      setIsResolvingAddress(false);
    }
  };

  const handleEditingMapClick = async (event: google.maps.MapMouseEvent) => {
    if (!event.latLng) return;
    await resolveEditingFromPoint(event.latLng.lat(), event.latLng.lng());
  };

  const handleEditingMarkerDragEnd = async (event: google.maps.MapMouseEvent) => {
    if (!event.latLng) return;
    await resolveEditingFromPoint(event.latLng.lat(), event.latLng.lng());
  };

  const filteredClients = React.useMemo(() => {
    const query = clientSearch.trim().toLowerCase();
    if (!query) return clients;
    return clients.filter((client) => {
      const haystack = [
        client.name,
        client.email,
        client.phone,
        client.contact ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [clients, clientSearch]);

  // Web Testing Backlog S3.1 -- "sobrang haba ng ibang table" (some tables are too long),
  // suggesting either a filter or a View More. The furniture catalog is 217 items across 19
  // categories (see mobile DEVELOPER_GUIDE.md), rendered here with no filter, no pagination, at all --
  // by far the longest unfiltered table in the app. Following the Clients table's existing
  // filter pattern rather than introducing a second UI convention.
  const filteredFurnitures = React.useMemo(() => {
    const query = furnitureSearch.trim().toLowerCase();
    // QF-8: category and status are picked from lists; the box searches every column.
    return furnitures.filter((item) =>
      (furnitureCategory === 'all' || item.category === furnitureCategory) &&
      (furnitureStatus === 'all' || item.status === furnitureStatus) &&
      (!query || [item.name ?? '', item.category, item.status].join(' ').toLowerCase().includes(query))
    );
  }, [furnitures, furnitureSearch, furnitureCategory, furnitureStatus]);

  // Team QA 2026-10-25: 217 rows on one screen; ten per page with Previous / Next.
  const furniturePageView = pageOf(filteredFurnitures, furniturePage, FURNITURE_PAGE_SIZE);

  const accountBalanceByClient = React.useMemo(() => {
    return new Map(accountBalances.map((balance) => [balance.customerId, balance]));
  }, [accountBalances]);

  const getClientDisplayName = React.useCallback(
    (clientId: string, fallback?: string) =>
      clients.find((client) => client.id === clientId)?.name ?? fallback ?? 'Unknown customer',
    [clients]
  );

  const getPropertyDisplayName = React.useCallback(
    (propertyId?: string, fallback?: string) =>
      properties.find((property) => property.id === propertyId)?.name ?? fallback ?? 'No property linked',
    [properties]
  );

  const filteredFinancialTransactions = React.useMemo(() => {
    const searchValue = transactionSearch.trim().toLowerCase();
    return financialTransactions.filter((transaction) => {
      const matchesType =
        transactionTypeFilter === 'all' || transaction.type === transactionTypeFilter;
      const matchesStatus =
        transactionStatusFilter === 'all' || transaction.status === transactionStatusFilter;
      const matchesSearch =
        !searchValue ||
        [
          transaction.customerName ?? '',
          transaction.customerEmail ?? '',
          transaction.propertyName ?? '',
          transaction.description,
          transaction.referenceNumber ?? '',
          transaction.type,
          transaction.recordedDate,
        ]
          .join(' ')
          .toLowerCase()
          .includes(searchValue);
      return matchesType && matchesStatus && matchesSearch;
    });
  }, [financialTransactions, transactionSearch, transactionTypeFilter, transactionStatusFilter]);

  // Team QA 2026-11-01 (QG-11): one list of what is priced. A lot with a house is priced by its listing.
  const pricingPage = pageOf(
    [
      ...properties.map((property) => ({ kind: 'property' as const, property })),
      ...lots.filter((lot) => !properties.some((property) => property.id === lot.propertyId)).map((lot) => ({ kind: 'lot' as const, lot })),
    ],
    propertiesPage,
    LIST_PAGE_SIZE,
  );

  const filteredPaymentSchedules = React.useMemo(() => {
    const searchValue = scheduleSearch.trim().toLowerCase();
    return paymentSchedules.filter((schedule) => {
      const matchesSearch =
        !searchValue ||
        [
          schedule.customerName ?? getClientDisplayName(schedule.customerId),
          schedule.customerEmail ?? '',
          schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId),
          schedule.propertyType,
          schedule.id,
        ]
          .join(' ')
          .toLowerCase()
          .includes(searchValue);
      const matchesOverdue = !showOnlyOverdueSchedules || isScheduleOverdue(schedule);
      return matchesSearch && matchesOverdue;
    });
  }, [
    getClientDisplayName,
    getPropertyDisplayName,
    isScheduleOverdue,
    paymentSchedules,
    scheduleSearch,
      showOnlyOverdueSchedules,
    ]);

  // Dashboard-overview preview lists, filtered by the ONE search box above the four overview
  // cards -- separate from filteredClients/filteredFinancialTransactions/filteredPaymentSchedules
  // above, which back the Client Workspace's own per-tab searches.
  const dashboardFilteredClients = React.useMemo(() => {
    const q = dashboardSearch.trim().toLowerCase();
    // QA #5: the whole list; each overview card shows four and expands in place (ExpandableList).
    // An archived account is not an active client, so it leaves the overview; a typed search still finds it.
    if (!q) return clients.filter((client) => !client.archived);
    return clients.filter((client) =>
      [client.name, client.email, client.phone].join(' ').toLowerCase().includes(q)
    );
  }, [clients, dashboardSearch]);

  const dashboardFilteredTransactions = React.useMemo(() => {
    const q = dashboardSearch.trim().toLowerCase();
    if (!q) return financialTransactions;
    return financialTransactions.filter((transaction) =>
      [
        transaction.customerName ?? getClientDisplayName(transaction.customerId),
        transaction.description,
        transaction.referenceNumber ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [financialTransactions, dashboardSearch, getClientDisplayName]);

  const dashboardFilteredSchedules = React.useMemo(() => {
    const q = dashboardSearch.trim().toLowerCase();
    if (!q) return paymentSchedules;
    return paymentSchedules.filter((schedule) =>
      [
        schedule.customerName ?? getClientDisplayName(schedule.customerId),
        schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [paymentSchedules, dashboardSearch, getClientDisplayName, getPropertyDisplayName]);

  useEffect(() => {
    if (activeClientId && !clients.some((client) => client.id === activeClientId)) {
      setActiveClientId('');
      setIsClientDetailSheetOpen(false);
      setEditingClient(null);
      setEditingClientData(null);
    }
  }, [activeClientId, clients]);

  const activeClient = activeClientId
    ? clients.find((client) => client.id === activeClientId) ?? null
    : null;
  const activeClientBalance = activeClientId
    ? accountBalanceByClient.get(activeClientId) ?? null
    : null;
  const activeClientSchedules = activeClientId
    ? paymentSchedules.filter((schedule) => schedule.customerId === activeClientId)
    : [];
  // Team QA 2026-10-26: the down payment is typed as an amount; the percentage follows from it.
  const scheduleProperty = properties.find((property) => property.id === scheduleForm.propertyId);
  const scheduleRemaining = scheduleProperty
    ? remainingToPay(scheduleProperty.price, scheduleProperty.id, financialTransactions.filter((t) => t.customerId === scheduleForm.clientId))
    : 0;
  const scheduleDownPct = scheduleForm.downPaymentAmount.trim() === ''
    ? null
    : downPaymentPercent(Number(scheduleForm.downPaymentAmount), scheduleRemaining);
  const propertyHolders = new Map(
    properties.map((property) => [property.id, findListingHolder(property.id, null, paymentSchedules, financialTransactions)] as const),
  );
  const quotationProperty = properties.find((property) => property.id === quotationForm.propertyId);
  const quotationDownPct = !quotationProperty || quotationForm.downPaymentAmount.trim() === ''
    ? null
    : downPaymentPercent(Number(quotationForm.downPaymentAmount), quotationProperty.price);
  const activeClientQuotations = activeClientId
    ? quotations.filter((quotation) => quotation.customerId === activeClientId)
    : [];
  const activeClientTransactions = activeClientId
    ? financialTransactions.filter((transaction) => transaction.customerId === activeClientId)
    : [];
  // Scope 8.3: a customer's inquiry and appointment history, every department, newest first.
  const activeClientInquiries = activeClientId
    ? allInquiries.filter((inquiry) => inquiry.userId === activeClientId)
    : [];
  const activeClientAppointments = activeClientId
    ? appointments.filter((appointment) => appointment.userId === activeClientId)
    : [];
  const detailClient = editingClient
    ? clients.find((client) => client.id === editingClient) ?? null
    : null;
  const detailClientBalance = detailClient
    ? accountBalanceByClient.get(detailClient.id) ?? null
    : null;
  const detailClientSchedules = detailClient
    ? paymentSchedules.filter((schedule) => schedule.customerId === detailClient.id)
    : [];

  const totalOutstandingDue = accountBalances.reduce(
    (sum, balance) => sum + (balance.totalDue ?? 0),
    0
  );
  const overdueScheduleCount = paymentSchedules.filter((schedule) => isScheduleOverdue(schedule)).length;
  const overdueWatchlist = React.useMemo(
    () => paymentSchedules.filter((schedule) => isScheduleOverdue(schedule)).slice(0, 3),
    [isScheduleOverdue, paymentSchedules]
  );

  const resetNewClientForm = React.useCallback(() => {
    setNewClientData(createEmptyClientForm());
  }, []);

  const sendPaymentReminder = async (schedule: PaymentScheduleRecord) => {
    if (sendingReminderFor === schedule.id) return;
    setSendingReminderFor(schedule.id);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) { toast.error('Not authenticated.'); return; }
      const clientName = getClientDisplayName(schedule.customerId);
      const propertyName = schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId);
      const res = await fetch('/api/notify-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          uids: [schedule.customerId],
          notification: {
            type: 'payment_reminder',
            title: 'Payment Reminder',
            message: `Your payment schedule for ${propertyName} has a monthly amortization of ${formatPeso(schedule.monthlyAmortization)}. Please ensure timely payment.`,
          },
        }),
      });
      if (!res.ok) throw new Error('API error');
      toast.success(`Reminder sent to ${clientName}.`);
    } catch {
      toast.error('Failed to send reminder. Please try again.');
    } finally {
      setSendingReminderFor(null);
    }
  };

  const resetTransactionForm = React.useCallback((clientId = '') => {
    setTransactionForm(createEmptyTransactionForm(clientId));
  }, []);

  const resetScheduleForm = React.useCallback((clientId = '') => {
    setScheduleForm(createEmptyScheduleForm(clientId));
    setConvertingQuotationId(null);
  }, []);

  const resetQuotationForm = React.useCallback((clientId = '') => {
    setQuotationForm(createEmptyQuotationForm(clientId));
  }, []);

  const closeClientDetailSheet = React.useCallback(() => {
    setIsClientDetailSheetOpen(false);
    setEditingClient(null);
    setEditingClientData(null);
  }, []);

  const handleClientDetailSheetOpenChange = React.useCallback((open: boolean) => {
    if (!open) {
      closeClientDetailSheet();
      return;
    }
    setIsClientDetailSheetOpen(true);
  }, [closeClientDetailSheet]);

  const openClientDetail = React.useCallback((client: LocalClient) => {
    setActiveClientId(client.id);
    setEditingClient(client.id);
    setEditingClientData(toEditableClient(client));
    setClientWorkspaceTab('records');
    setIsClientDetailSheetOpen(true);
  }, [toEditableClient]);

  const openQuickAction = React.useCallback((action: ClientQuickAction, clientId?: string) => {
    const resolvedClientId = clientId ?? activeClientId;
    setActiveQuickAction(action);
    setClientWorkspaceTab('actions');
    if (!resolvedClientId) return;
    setActiveClientId(resolvedClientId);
    if (action === 'transaction') {
      setTransactionForm((prev) => ({ ...prev, clientId: resolvedClientId }));
    }
    if (action === 'schedule') {
      setScheduleForm((prev) => ({ ...prev, clientId: resolvedClientId }));
      setConvertingQuotationId(null);
    }
    if (action === 'quotation') {
      setQuotationForm((prev) => ({ ...prev, clientId: resolvedClientId }));
    }
  }, [activeClientId]);

  useEffect(() => {
    if (currentPage !== 'clients' || !pendingReservationPropertyId) return;
    const propertyId = pendingReservationPropertyId;
    pendingReservationPropertyId = null;
    openQuickAction('transaction');
    setTransactionForm((prev) => ({ ...prev, propertyId, type: 'reservation' }));
  }, [currentPage, openQuickAction]);

  const saveClientEdits = React.useCallback(async () => {
    if (!editingClient || !editingClientData) return;
    const client = clients.find((entry) => entry.id === editingClient);
    if (!client) return;

    // Contact details ONLY (QA 2026-10-13, Q89). This sheet used to save typed-in Balance, Available,
    // Credits and Debits, and then overwrite the balance record from them: a customer's balance could
    // change with no approval and no ledger row, and even an untouched save rewrote `totalPaid` from
    // the credits figure, which counts reservations. Money moves only through Record Transaction.
    const updatedClient: LocalClient = {
      ...client,
      name: editingClientData.name,
      email: editingClientData.email,
      phone: editingClientData.phone,
      contact: editingClientData.contact,
    };

    setIsSavingClientDetails(true);
    setClients((prev) => prev.map((entry) => (entry.id === client.id ? updatedClient : entry)));
    setActiveClientId(client.id);

    try {
      // The sign-in email moves with the record's (scope 7.4 lets the accountant edit Email), so the
      // two can no longer drift apart; the server writes `users.email` itself.
      if (updatedClient.email.trim().toLowerCase() !== (client.email ?? '').trim().toLowerCase()) {
        await accountsRequest({ action: 'update-customer-email', targetUid: client.id, email: updatedClient.email });
      }
      await updateDoc(doc(db, 'users', client.id), {
        name: updatedClient.name,
        phone: updatedClient.phone,
        contact: updatedClient.contact ?? '',
      });
      closeClientDetailSheet();
      toast.success('Customer details updated.');
    } catch (error) {
      console.error('Failed to update customer', error);
      setClients((prev) => prev.map((entry) => (entry.id === client.id ? client : entry)));
      toast.error(error instanceof Error && error.message ? error.message : 'Could not update customer details. Please try again.');
    } finally {
      setIsSavingClientDetails(false);
    }
  }, [clients, closeClientDetailSheet, editingClient, editingClientData]);

  const toggleArchiveClient = React.useCallback(async (id: string, archived: boolean) => {
    const willBeArchived = !archived;
    setClients((prev) =>
      prev.map((entry) =>
        entry.id === id
          ? { ...entry, archived: willBeArchived, status: willBeArchived ? 'Archived' : 'Active' }
          : entry
      )
    );
    try {
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'users', id), {
        archived: willBeArchived,
        archivedAt: willBeArchived ? now : null,
        restoredAt: !willBeArchived ? now : null,
      });
      const signInSynced = await syncArchivedSignIn(id);
      // B84: restore only. The archive branch wrote `archived: true` immediately above, and
      // /api/notify-role skips archived recipients — so the "Account Archived" notification was
      // never written for anyone, client or staff, and had not been since B40. It is dropped
      // rather than reordered because an archived user is signed out and blocked from logging
      // in, so the notification had no reader even in principle.
      if (!willBeArchived) {
        await createNotification({
          uid: id,
          type: 'account',
          title: 'Account Restored',
          message: 'Your account has been restored. You may log in again.',
        });
      }
      if (signInSynced) {
        toast.success(willBeArchived ? 'Customer account archived.' : 'Customer account restored.');
      } else {
        toast.warning(
          willBeArchived
            ? 'Customer archived, but their sign-in could not be blocked yet. Restore and archive again to retry.'
            : 'Customer restored, but their sign-in could not be re-enabled yet. Archive and restore again to retry.'
        );
      }
    } catch (error) {
      console.error('Failed to toggle customer archive status', error);
      setClients((prev) =>
        prev.map((entry) =>
          entry.id === id ? { ...entry, archived, status: archived ? 'Archived' : 'Active' } : entry
        )
      );
      toast.error('Could not update archive status. Please try again.');
    }
  }, []);

  const newPropertyLotTotal = lotTotalPrice({ areaSqm: Number(newPropertyData.lotArea), pricePerSqm: lots.find((lot) => lot.id === pickerLotId)?.pricePerSqm ?? null });

  const createNewProperty = async () => {
    const priceRaw = typeof newPropertyData.price === 'string' ? newPropertyData.price.trim() : String(newPropertyData.price ?? '');
    const latRaw = newPropertyData.lat.trim();
    const lngRaw = newPropertyData.lng.trim();
    const lotArea = Number(newPropertyData.lotArea);
    const areaProblem = lotListingProblem({ type: newPropertyData.type, lotArea });
    if (areaProblem) { toast.error(areaProblem); return; }
    const price = newPropertyData.type === 'Lot Only'
      ? lotTotalPrice({ areaSqm: lotArea, pricePerSqm: lots.find((lot) => lot.id === pickerLotId)?.pricePerSqm ?? null }) ?? 0
      : priceRaw ? Number(priceRaw) : 0;
    const lat = latRaw ? Number(latRaw) : 0;
    const lng = lngRaw ? Number(lngRaw) : 0;
    const locationValue =
      newPropertyData.location.trim() ||
      newPropertyData.resolvedAddress.trim() ||
      newPropertyData.mapInput.trim();
    const resolvedAddressValue = newPropertyData.resolvedAddress.trim() || locationValue;
    const googleMapsUrlValue =
      newPropertyData.mapUrl.trim() ||
      (Number.isFinite(lat) && Number.isFinite(lng) && !(Math.abs(lat) < 0.000001 && Math.abs(lng) < 0.000001)
        ? `https://www.google.com/maps?q=${lat},${lng}`
        : '');

    if (!newPropertyData.name || !locationValue || !newPropertyData.type || !newPropertyData.status) {
      toast.error('Please fill in the required fields.');
      return;
    }

    const storiesRaw = typeof newPropertyData.stories === 'string' ? newPropertyData.stories.trim() : String(newPropertyData.stories ?? '');
    const storiesNum = storiesRaw ? Number(storiesRaw) : 1;
    const stories = Number.isFinite(storiesNum) ? Math.max(1, Math.floor(storiesNum)) : 1;

    // Team QA batch 6 (QF-5): a Lot Only listing is land, so it has no stories and no 3D model.
    const isLotOnly = newPropertyData.type === 'Lot Only';
    const requiredVariantKeys = isLotOnly ? [] : ['whole', ...Array.from({ length: stories }, (_, idx) => `floor_${idx + 1}`)];
    for (const key of requiredVariantKeys) {
      const file = arModelFiles[key];
      if (!file) {
        toast.error(`Please upload the ${key === 'whole' ? 'Whole' : `Floor ${key.replace('floor_', '')}`} .glb model.`);
        return;
      }
      if (!file.name.toLowerCase().endsWith('.glb')) {
        toast.error('Only .glb files are supported for 3D models.');
        return;
      }
    }

    try {
      setIsUploadingModel(true);
      const propertyRef = doc(collection(db, 'properties'));
      const propertyId = propertyRef.id;
      const arModels: Record<string, { url: string; label: string; scaleProfile: ArScaleProfile }> = {};

      for (const key of requiredVariantKeys) {
        const file = arModelFiles[key] as File;
        // Was unchecked entirely: only the file picker's `accept` attribute stood between a
        // multi-gigabyte file and Storage, and `accept` is a filter hint, not enforcement.
        const modelError = validateUploadFile(file, 'model', `${key} model`);
        if (modelError) {
          toast.error(modelError);
          setIsUploadingModel(false);
          return;
        }
        const storagePath = `properties/${propertyId}/ar/${key}.glb`;
        const storageRef = ref(await getStorageClient(), storagePath);
        // B68: normalise materials BEFORE upload. These models arrive spec-gloss
        // primary with a `metallicFactor: 0.5` core fallback, which Unity renders
        // correctly and Android's Filament-based AR viewer does not — the customer
        // saw a flat white massing model instead of a textured house. Fixing it in
        // the file corrects AR, the Unity editor and the Filament fallback at once.
        // Fail-open by construction: `data` is null when conversion could not run,
        // and we upload the original File rather than block the property.
        const normalized = await normalizePropertyModel(file);
        if (!normalized.converted) {
          console.warn(
            `[property-model] ${key}: uploaded unconverted — ${normalized.reason ?? 'unknown reason'}`
          );
        }
        await uploadBytes(storageRef, normalized.data ?? file, {
          contentType: 'model/gltf-binary',
        });
        // B87: never publish the download token -- `properties/{id}` is publicly readable, and a
        // token URL bypasses storage.rules. Both platforms read the model by path, signed in.
        const url = withoutDownloadToken(await getDownloadURL(storageRef));
        const label = key === 'whole' ? 'Whole' : `Floor ${key.replace('floor_', '')}`;
        arModels[key] = {
          url,
          label,
          scaleProfile: getPropertyModelScaleProfile({
            propertyType: newPropertyData.type,
            stories,
            variantKey: key,
          }),
        };
      }

      const wholeUrl = arModels.whole?.url ?? '';
      let imageUrl = '';
      if (propertyImageFile) {
        const imageError = validateUploadFile(propertyImageFile, 'image', 'property image');
        if (imageError) {
          toast.error(imageError);
          return;
        }
        const contentType = propertyImageFile.type || 'image/jpeg';
        const ext = (() => {
          const typeLower = contentType.toLowerCase();
          if (typeLower.includes('png')) return '.png';
          if (typeLower.includes('webp')) return '.webp';
          if (typeLower.includes('gif')) return '.gif';
          return '.jpg';
        })();
        const storagePath = `properties/${propertyId}/image${ext}`;
        const storageRef = ref(await getStorageClient(), storagePath);
        await uploadBytes(storageRef, propertyImageFile, { contentType });
        imageUrl = await getDownloadURL(storageRef);
      }

      const galleryUrls: string[] = [];
      for (let i = 0; i < propertyGalleryFiles.length; i += 1) {
        const file = propertyGalleryFiles[i];
        const galleryError = validateUploadFile(file, 'image', 'gallery image');
        if (galleryError) {
          toast.error(galleryError);
          return;
        }
        const contentType = file.type || 'image/jpeg';
        const ext = (() => {
          const typeLower = contentType.toLowerCase();
          if (typeLower.includes('png')) return '.png';
          if (typeLower.includes('webp')) return '.webp';
          if (typeLower.includes('gif')) return '.gif';
          return '.jpg';
        })();
        const storagePath = `properties/${propertyId}/gallery/${i}${ext}`;
        const storageRef = ref(await getStorageClient(), storagePath);
        await uploadBytes(storageRef, file, { contentType });
        galleryUrls.push(await getDownloadURL(storageRef));
      }

      const toOptionalInt = (s: string) => { const n = parseInt(s, 10); return Number.isFinite(n) && n > 0 ? n : undefined; };
      const toOptionalFloat = (s: string) => { const n = parseFloat(s); return Number.isFinite(n) && n > 0 ? n : undefined; };
      const payload: Record<string, unknown> = {
        name: newPropertyData.name,
        location: locationValue,
        type: newPropertyData.type,
        status: newPropertyData.status,
        price: Number.isFinite(price) ? price : 0,
        description: newPropertyData.description || '',
        image: resolvePropertyImage(newPropertyData.type, imageUrl, galleryUrls),
        ...(galleryUrls.length > 0 ? { images: galleryUrls } : {}),
        features: newPropertyData.featuresCsv
          ? newPropertyData.featuresCsv.split(',').map((f) => f.trim()).filter(Boolean)
          : [],
        coordinates: {
          lat: Number.isFinite(lat) ? lat : 0,
          lng: Number.isFinite(lng) ? lng : 0,
        },
        mapAddress: resolvedAddressValue,
        mapInput: newPropertyData.mapInput.trim(),
        googleMapsUrl: googleMapsUrlValue,
        // The parcel this design was placed on, when it was created by clicking a lot. Carried
        // through the SOD payload so /api/approve-pending can link the two AFTER approval -- the
        // property does not exist until then, so the lot cannot be claimed any earlier. Null for a
        // property placed by clicking bare map, which stays supported for anything off-plan.
        lotId: pickerLotId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...(isLotOnly ? {} : { stories }),
        arModels,
        ...(wholeUrl ? { arModelUrl: wholeUrl, modelUrl: wholeUrl, glbUrl: wholeUrl } : {}),
        ...(toOptionalInt(newPropertyData.bedrooms) !== undefined ? { bedrooms: toOptionalInt(newPropertyData.bedrooms) } : {}),
        ...(toOptionalInt(newPropertyData.bathrooms) !== undefined ? { bathrooms: toOptionalInt(newPropertyData.bathrooms) } : {}),
        ...(toOptionalInt(newPropertyData.parkingSlots) !== undefined ? { parkingSlots: toOptionalInt(newPropertyData.parkingSlots) } : {}),
        ...(toOptionalFloat(newPropertyData.floorArea) !== undefined ? { floorArea: toOptionalFloat(newPropertyData.floorArea) } : {}),
        ...(toOptionalFloat(newPropertyData.lotArea) !== undefined ? { lotArea: toOptionalFloat(newPropertyData.lotArea) } : {}),
        ...(newPropertyData.completionYear.trim() ? { completionYear: newPropertyData.completionYear.trim() } : {}),
        ...(newPropertyData.developer.trim() ? { developer: newPropertyData.developer.trim() } : {}),
        ...(newPropertyData.videoUrl.trim() ? { videoUrl: newPropertyData.videoUrl.trim() } : {}),
        ...(newPropertyData.paymentScheme.trim() ? { paymentScheme: newPropertyData.paymentScheme.trim() } : {}),
        ...(newPropertyData.tagsCsv.trim()
          ? { tags: newPropertyData.tagsCsv.split(',').map((t) => t.trim()).filter(Boolean) }
          : {}),
      };

      const approvalRef = await addDoc(collection(db, 'pendingApprovals'), {
        type: 'property_listing',
        status: 'pending',
        submittedBy: currentUser.id,
        submittedByName: currentUser.name,
        submittedByRole: 'accountant',
        submittedAt: new Date().toISOString(),
        summary: `New property listing: ${newPropertyData.name}`,
        data: {
          propertyId,
          ...payload,
        },
      });
      // No Owner approval (Bench, 2026-10-21): the record is carried out at once.
      const listingResult = await carryOutOwnSubmission(approvalRef.id);
      if (listingResult.ok) void loadProperties();
      setNewPropertyData({
        name: '',
        location: MALOLOS_HEIGHTS_LOCATION,
        type: DEFAULT_PROPERTY_TYPE as string,
        status: 'Available',
        stories: '1',
        price: '',
        description: '',
        featuresCsv: '',
        lat: String(ESTATE_PICKER_CENTER.lat),
        lng: String(ESTATE_PICKER_CENTER.lng),
        mapInput: '',
        resolvedAddress: '',
        mapUrl: '',
        bedrooms: '',
        bathrooms: '',
        parkingSlots: '',
        floorArea: '',
        lotArea: '',
        completionYear: '',
        developer: '',
        videoUrl: '',
        paymentScheme: '',
        tagsCsv: '',
      });
      setArModelFiles({});
      setModelInputKey((prev) => prev + 1);
      setImageInputKey((prev) => prev + 1);
      setPropertyImageFile(null);
      setGalleryInputKey((prev) => prev + 1);
      setPropertyGalleryFiles([]);
      reportCarriedOut(listingResult, 'Property listed.');
    } catch (error) {
      console.error('Failed to create property', error);
      const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
      toast.error(`Could not save property.${code ? ` (${code})` : ''}`);
    } finally {
      setIsUploadingModel(false);
    }
  };

  // Q69/Q70: one in-flight slot for every row-level write on this surface. It supplies the
  // disable, suppresses a double-click, and rolls the optimistic update back on failure --
  // which matters most here, because the properties list is a one-shot fetchProperties() and
  // not an onSnapshot, so a failed delete previously hid the row for the whole session.
  const { isPending, guard } = useGuardedWrite();

  const saveLotStatus = (lotId: string, status: LotStatus) =>
    guard(`lot-${lotId}`, {
      write: async () => {
        await updateLotStatus(lotId, status, currentUser.id);
        toast.success('Lot status saved.');
      },
      errorMessage: 'The lot status could not be saved.',
    });

  const removeLot = (lot: Lot) =>
    guard(`remove-lot-${lot.id}`, {
      write: async () => {
        await deleteLot(lot.id);
        toast.success(`${lotLabel(lot)} deleted.`);
      },
      errorMessage: 'The lot could not be deleted. Please try again.',
    });

  // Team QA 2026-10-30: status on each line of Property Pricing. The house's lot follows it.
  const saveListingStatus = (property: PropertyRecord, status: PropertyRecord['status']) => {
    const holder = findListingHolder(property.id, null, paymentSchedules, financialTransactions);
    if (holder && status === 'Available') {
      toast.error(`${describeHolder(holder)} It cannot be set Available. ${howToFree(holder)}`);
      return;
    }
    const previous = properties;
    void guard(`status-${property.id}`, {
      optimistic: () => setProperties((prev) => prev.map((p) => (p.id === property.id ? { ...p, status } : p))),
      rollback: () => setProperties(previous),
      write: async () => {
        await updateDoc(doc(db, 'properties', property.id), { status, updatedAt: new Date().toISOString() });
        invalidatePropertiesCache();
        const lot = lots.find((entry) => entry.propertyId === property.id);
        if (lot) {
          await updateLotStatus(lot.id, status.toLowerCase() as LotStatus, currentUser.id).catch((error) =>
            console.warn('The lot did not follow its house', error),
          );
        }
        toast.success('Status saved.');
      },
      errorMessage: 'The status could not be saved. Please try again.',
    });
  };

  const deleteProperty = (propertyId: string) => {
    const previous = properties;
    return guard(propertyId, {
      optimistic: () => setProperties((prev) => prev.filter((p) => p.id !== propertyId)),
      rollback: () => setProperties(previous),
      write: async () => {
        await deleteDoc(doc(db, 'properties', propertyId));
        invalidatePropertiesCache();
        toast.success('Property deleted.');
      },
      errorMessage: 'Could not delete the property. Please try again.',
    });
  };

  // Scope 7.4: an archived customer "can be restored or permanently deleted". The server refuses an
  // account that is not archived and keeps the ledger, appointments and inquiries.
  const deleteArchivedClient = (clientId: string) => {
    const previous = clients;
    return guard(`delete-client-${clientId}`, {
      optimistic: () => setClients((prev) => prev.filter((c) => c.id !== clientId)),
      rollback: () => setClients(previous),
      write: async () => {
        await accountsRequest({ action: 'delete-customer', targetUid: clientId });
        toast.success('Customer account permanently deleted.');
      },
      errorMessage: (error) => (error instanceof Error ? error.message : 'Could not delete the account. Please try again.'),
    });
  };

  const createNewFurniture = async () => {
    const category = newFurnitureData.category.trim();
    const priceNum = Number(newFurnitureData.price);
    if (!category) {
      toast.error('Please enter a furniture category.');
      return;
    }
    if (!furnitureModelFile) {
      toast.error('Please upload a .glb file for the furniture model.');
      return;
    }
    if (!furnitureModelFile.name.toLowerCase().endsWith('.glb')) {
      toast.error('Only .glb files are supported for furniture models.');
      return;
    }
    const furnitureModelError = validateUploadFile(furnitureModelFile, 'model', 'furniture model');
    if (furnitureModelError) {
      toast.error(furnitureModelError);
      return;
    }

    setIsUploadingFurniture(true);
    try {
      const furnitureRef = doc(collection(db, 'furnitures'));
      const storageRef = ref(await getStorageClient(), `furnitures/${furnitureRef.id}/model.glb`);
      await uploadBytes(storageRef, furnitureModelFile, {
        contentType: furnitureModelFile.type || 'model/gltf-binary',
      });
      const modelUrl = await getDownloadURL(storageRef);

      await setDoc(furnitureRef, {
        category,
        price: Number.isFinite(priceNum) ? priceNum : 0,
        status: newFurnitureData.status,
        modelUrl,
        glbUrl: modelUrl,
        scaleProfile: getFurnitureScaleProfile(category),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      setNewFurnitureData({
        category: '',
        price: '',
        status: 'Available',
      });
      setFurnitureModelFile(null);
      setFurnitureModelInputKey((prev) => prev + 1);
      toast.success('Furniture item created successfully.');
    } catch (error) {
      console.error('Failed to create furniture', error);
      toast.error('Could not save furniture. Please try again.');
    } finally {
      setIsUploadingFurniture(false);
    }
  };

  const deleteFurniture = (furnitureId: string) => {
    const previous = furnitures;
    return guard(furnitureId, {
      optimistic: () => {
        setFurnitures((prev) => prev.filter((item) => item.id !== furnitureId));
        if (editingFurniture === furnitureId) {
          setEditingFurniture(null);
          setEditingFurnitureData(null);
          setEditingFurnitureModelFile(null);
          setEditingFurnitureModelInputKey((prev) => prev + 1);
        }
      },
      rollback: () => setFurnitures(previous),
      write: async () => {
        await deleteDoc(doc(db, 'furnitures', furnitureId));
        toast.success('Furniture item deleted.');
      },
      errorMessage: 'Could not delete this furniture item. Please try again.',
    });
  };

  const startFurnitureEdit = (item: FurnitureRecord) => {
    setEditingFurniture(item.id);
    setEditingFurnitureData({
      category: item.category,
      priceInput: String(item.price),
      status: item.status,
      modelUrl: item.modelUrl,
      glbUrl: item.glbUrl,
    });
    setEditingFurnitureModelFile(null);
    setEditingFurnitureModelInputKey((prev) => prev + 1);
  };

  const cancelFurnitureEdit = () => {
    setEditingFurniture(null);
    setEditingFurnitureData(null);
    setEditingFurnitureModelFile(null);
    setEditingFurnitureModelInputKey((prev) => prev + 1);
  };

  const saveFurnitureEdits = async () => {
    if (!editingFurniture || !editingFurnitureData) return;
    const category = editingFurnitureData.category.trim();
    const priceNum = Number(editingFurnitureData.priceInput);
    if (!category) {
      toast.error('Furniture category is required.');
      return;
    }
    if (editingFurnitureModelFile && !editingFurnitureModelFile.name.toLowerCase().endsWith('.glb')) {
      toast.error('Only .glb files are supported.');
      return;
    }
    if (editingFurnitureModelFile) {
      const editModelError = validateUploadFile(editingFurnitureModelFile, 'model', 'furniture model');
      if (editModelError) {
        toast.error(editModelError);
        return;
      }
    }

    setIsSavingFurnitureEdit(true);
    try {
      let modelUrl = editingFurnitureData.modelUrl ?? editingFurnitureData.glbUrl ?? '';
      if (editingFurnitureModelFile) {
        const storageRef = ref(await getStorageClient(), `furnitures/${editingFurniture}/model.glb`);
        await uploadBytes(storageRef, editingFurnitureModelFile, {
          contentType: editingFurnitureModelFile.type || 'model/gltf-binary',
        });
        modelUrl = await getDownloadURL(storageRef);
      }

      const payload = {
        category,
        price: Number.isFinite(priceNum) ? priceNum : 0,
        status: editingFurnitureData.status,
        modelUrl: modelUrl || '',
        glbUrl: modelUrl || '',
        scaleProfile: getFurnitureScaleProfile(category),
        updatedAt: new Date().toISOString(),
      };

      await updateDoc(doc(db, 'furnitures', editingFurniture), payload);
      setFurnitures((prev) =>
        prev.map((item) =>
          item.id === editingFurniture
            ? {
                ...item,
                category: payload.category,
                price: payload.price,
                status: payload.status,
                modelUrl: payload.modelUrl || undefined,
                glbUrl: payload.glbUrl || undefined,
                updatedAt: payload.updatedAt,
              }
            : item
        )
      );
      cancelFurnitureEdit();
      toast.success('Furniture item updated.');
    } catch (error) {
      console.error('Failed to save furniture edits', error);
      toast.error('Could not save furniture edits. Please try again.');
    } finally {
      setIsSavingFurnitureEdit(false);
    }
  };

  // A save writes the activity record, then carries it out. When that second step fails the record
  // is kept and shows as "Not saved yet" above its list, with a button to finish it.
  const finishSaving = async (id: string) => {
    const result = await carryOutOwnSubmission(id);
    reportCarriedOut(result, 'Saved.');
    if (result.ok) void loadProperties();
  };

  const reportCarriedOut = (result: { ok: boolean; error?: string }, done: string) => {
    if (result.ok) toast.success(done);
    else toast.error(`Not saved yet: ${result.error ?? 'please try again.'} Use "Finish saving" above the list.`);
  };

  // One writer for every recorded transaction: an accountant activity record carried out at once.
  const submitTransactionRecord = async (
    target: LocalClient,
    linkedProperty: { id: string; name: string } | null,
    fields: {
      type: FinancialTransactionType;
      amount: number;
      description: string;
      paymentMethod: FinancialPaymentMethod;
      referenceNumber: string;
      recordedDate: string;
    },
  ) => {
    const txRef = await addDoc(collection(db, 'pendingApprovals'), {
      type: 'financial_transaction',
      status: 'pending',
      submittedBy: currentUser.id,
      submittedByName: currentUser.name,
      submittedByRole: 'accountant',
      submittedAt: new Date().toISOString(),
      summary: `${fields.type} of ${formatCurrency(fields.amount)} for ${target.name}`,
      clientName: target.name,
      data: {
        customerId: target.id,
        customerName: target.name,
        customerEmail: target.email,
        propertyId: linkedProperty?.id ?? null,
        propertyName: linkedProperty?.name ?? null,
        type: fields.type,
        amount: fields.amount,
        description: fields.description,
        paymentMethod: fields.paymentMethod,
        referenceNumber: fields.referenceNumber || null,
        recordedDate: fields.recordedDate,
        processedBy: currentUser.id,
        processedByName: currentUser.name,
      },
    });
    const carried = await carryOutOwnSubmission(txRef.id);
    return carried;
  };

  // Team QA 2026-10-25: "Record this month's payment" on a linked schedule.
  const [payingSchedule, setPayingSchedule] = useState<PaymentScheduleRecord | null>(null);
  const [isRecordingSchedulePayment, setIsRecordingSchedulePayment] = useState(false);
  const recordSchedulePayment = async (input: SchedulePaymentInput) => {
    const schedule = payingSchedule;
    const target = schedule ? clients.find((c) => c.id === schedule.customerId) : undefined;
    if (!schedule || !target) {
      toast.error('Customer not found.');
      return;
    }
    setIsRecordingSchedulePayment(true);
    try {
      const result = await submitTransactionRecord(
        target,
        { id: schedule.propertyId, name: schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId) },
        { type: 'payment', ...input },
      );
      setPayingSchedule(null);
      reportCarriedOut(result, 'Payment recorded.');
    } catch (error) {
      console.error('Failed to record the schedule payment', error);
      toast.error('Could not record the payment. Please try again.');
    } finally {
      setIsRecordingSchedulePayment(false);
    }
  };

  // Team QA 2026-10-26: unlink a house for non-payment, or transfer it to another customer.
  const [transferringSchedule, setTransferringSchedule] = useState<PaymentScheduleRecord | null>(null);
  const [changingScheduleId, setChangingScheduleId] = useState<string | null>(null);
  const submitScheduleChange = async (
    kind: 'schedule_cancellation' | 'property_transfer',
    schedule: PaymentScheduleRecord,
    to?: TransferCustomer,
  ) => {
    const fromName = clients.find((c) => c.id === schedule.customerId)?.name ?? schedule.customerName ?? '';
    const propertyName = schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId);
    setChangingScheduleId(schedule.id);
    try {
      const ref = await addDoc(collection(db, 'pendingApprovals'), {
        type: kind,
        status: 'pending',
        submittedBy: currentUser.id,
        submittedByName: currentUser.name,
        submittedByRole: 'accountant',
        submittedAt: new Date().toISOString(),
        summary: to ? `Transfer of ${propertyName} from ${fromName} to ${to.name}` : `${propertyName} unlinked from ${fromName} for non-payment`,
        clientName: fromName,
        data: {
          scheduleId: schedule.id,
          customerId: schedule.customerId,
          customerName: fromName,
          propertyId: schedule.propertyId,
          propertyName,
          ...(to ? { toCustomerId: to.id, toCustomerName: to.name, toCustomerEmail: to.email ?? '' } : { reason: 'Non-payment' }),
        },
      });
      const result = await carryOutOwnSubmission(ref.id);
      if (result.ok) {
        setTransferringSchedule(null);
        toast.success(to ? `${propertyName} transferred to ${to.name}.` : `${propertyName} unlinked.`);
      } else {
        toast.error(`Not saved: ${result.error ?? 'please try again.'}`);
      }
    } catch (error) {
      console.error('Failed to change the payment schedule', error);
      toast.error('Could not save. Please try again.');
    } finally {
      setChangingScheduleId(null);
    }
  };

  // Team QA 2026-10-27 (batch 5, QE-1): cancel a reservation or payment hold on a house with no
  // schedule, so it is Available again. Same record-then-carry-out path as Unlink.
  const [cancellingReservationFor, setCancellingReservationFor] = useState<string | null>(null);
  const cancelReservation = async (property: PropertyRecord, holder: ListingHolder) => {
    const customerName = clients.find((c) => c.id === holder.customerId)?.name ?? holder.customerName ?? '';
    setCancellingReservationFor(property.id);
    try {
      const ref = await addDoc(collection(db, 'pendingApprovals'), {
        type: 'reservation_cancellation',
        status: 'pending',
        submittedBy: currentUser.id,
        submittedByName: currentUser.name,
        submittedByRole: 'accountant',
        submittedAt: new Date().toISOString(),
        summary: `Reservation on ${property.name} cancelled for ${customerName || 'a customer'}`,
        clientName: customerName,
        data: {
          customerId: holder.customerId,
          customerName,
          propertyId: property.id,
          propertyName: property.name,
          reason: 'Reservation cancelled',
        },
      });
      const result = await carryOutOwnSubmission(ref.id);
      if (result.ok) toast.success(`Reservation on ${property.name} cancelled. It is Available again.`);
      else toast.error(`Not saved: ${result.error ?? 'please try again.'}`);
    } catch (error) {
      console.error('Failed to cancel the reservation', error);
      toast.error('Could not save. Please try again.');
    } finally {
      setCancellingReservationFor(null);
    }
  };

  const voidTransaction = async () => {
    const target = voidTarget;
    const reason = voidReason.trim();
    if (!target || !reason) return;
    const customerName = clients.find((c) => c.id === target.customerId)?.name ?? target.customerName ?? '';
    setIsVoiding(true);
    try {
      const ref = await addDoc(collection(db, 'pendingApprovals'), {
        type: 'transaction_void',
        status: 'pending',
        submittedBy: currentUser.id,
        submittedByName: currentUser.name,
        submittedByRole: 'accountant',
        submittedAt: new Date().toISOString(),
        summary: `Voided ${target.type} for ${customerName || 'a customer'}`,
        clientName: customerName,
        data: {
          transactionId: target.id,
          customerId: target.customerId,
          customerName,
          propertyId: target.propertyId ?? null,
          propertyName: target.propertyName ?? null,
          transactionType: target.type,
          amount: target.amount,
          reason: voidThenEdit ? `Corrected: ${reason}` : reason,
        },
      });
      const result = await carryOutOwnSubmission(ref.id);
      if (!result.ok) {
        toast.error(`Not saved: ${result.error ?? 'please try again.'}`);
        return;
      }
      setVoidTarget(null);
      if (voidThenEdit) {
        // Edit = void + a new, corrected row: the form opens with the old values to correct.
        openQuickAction('transaction', target.customerId);
        setTransactionForm({
          ...createEmptyTransactionForm(target.customerId),
          propertyId: target.propertyId || 'none',
          description: target.description,
          amount: String(Math.abs(target.amount)),
          recordedDate: target.recordedDate || getCurrentDateInputValue(),
          type: target.type,
          paymentMethod: (target.paymentMethod as FinancialPaymentMethod) ?? 'cash',
        });
        toast.success('Voided. Correct the details and record it again.');
      } else {
        toast.success('Transaction voided. The balance was updated.');
      }
    } catch (error) {
      console.error('Failed to void the transaction', error);
      toast.error('Could not save. Please try again.');
    } finally {
      setIsVoiding(false);
    }
  };

  const recordTransaction = async () => {
    const errors: Record<string, string> = {};
    if (!transactionForm.clientId) errors.clientId = 'Please select a customer.';
    if (!transactionForm.description.trim()) errors.description = 'Description is required.';
    const amountNum = Number(transactionForm.amount);
    if (!transactionForm.amount) errors.amount = 'Amount is required.';
    else if (transactionAmountProblem(transactionForm.type, amountNum)) errors.amount = transactionAmountProblem(transactionForm.type, amountNum) as string;
    if (Object.keys(errors).length > 0) {
      setTxErrors(errors);
      return;
    }
    setTxErrors({});
    const target = clients.find((c) => c.id === transactionForm.clientId);
    if (!target) {
      toast.error('Customer not found.');
      return;
    }
    const linkedProperty =
      transactionForm.propertyId && transactionForm.propertyId !== 'none'
        ? properties.find((property) => property.id === transactionForm.propertyId)
        : null;

    setIsRecordingTransaction(true);
    try {
      const txResult = await submitTransactionRecord(target, linkedProperty ?? null, {
        type: transactionForm.type,
        amount: amountNum,
        description: transactionForm.description,
        paymentMethod: transactionForm.paymentMethod,
        referenceNumber: transactionForm.referenceNumber.trim(),
        recordedDate: transactionForm.recordedDate,
      });
      setActiveClientId(target.id);
      resetTransactionForm(target.id);
      setClientWorkspaceTab('transactions');
      reportCarriedOut(txResult, 'Transaction recorded.');
    } catch (error) {
      console.error('Failed to record transaction', error);
      toast.error('Could not record the transaction. Please try again.');
    } finally {
      setIsRecordingTransaction(false);
    }
  };

  const createNewClient = async () => {
    const errors: Record<string, string> = {};
    if (!newClientData.name.trim()) errors.name = 'Full name is required.';
    if (!newClientData.email.trim()) errors.email = 'Email address is required.';
    if (Object.keys(errors).length > 0) {
      setClientErrors(errors);
      return;
    }
    setClientErrors({});
    const emailLower = newClientData.email.trim().toLowerCase();
    const phoneTrim = newClientData.phone.trim();
    const hasDuplicate = clients.some((c) => {
      const matchesEmail = emailLower && c.email?.toLowerCase() === emailLower;
      const matchesPhone = phoneTrim && c.phone && c.phone === phoneTrim;
      return matchesEmail || matchesPhone;
    });
    if (hasDuplicate) {
      toast.error('A customer with this email or phone already exists.');
      return;
    }

    const creditsCalc =
      newClientData.credits !== ''
        ? Number(newClientData.credits)
        : 0;
    const debitsCalc =
      newClientData.debits !== ''
        ? Number(newClientData.debits)
        : 0;
    const balanceVal = newClientData.balance !== '' ? Number(newClientData.balance) : 0;

    const newClient: LocalClient = {
      id: (clients.length + 1).toString(),
      name: newClientData.name,
      email: newClientData.email,
      phone: newClientData.phone,
      balance: balanceVal,
      status: 'Active',
      joinDate: new Date().toISOString().split('T')[0],
      contact: newClientData.contact,
      transactions: [],
      credits: creditsCalc,
      debits: debitsCalc,
    };
    const availableCalc =
      newClientData.available !== ''
        ? Number(newClientData.available)
        : balanceVal + creditsCalc + debitsCalc;
    newClient.available = availableCalc;

    try {
      // Scope 7.4 "New Customer": the server creates the sign-in account and the record together
      // (an addDoc here made a record no one could sign in to) and emails a choose-a-password link.
      const created = await accountsRequest<{ uid: string; welcomeMail: 'sent' | 'failed' | 'not-configured' }>({
        action: 'create-customer',
        name: newClient.name,
        email: newClient.email,
        phone: newClient.phone,
        contact: newClient.contact ?? '',
        balance: newClient.balance,
        credits: creditsCalc,
        debits: debitsCalc,
        available: availableCalc,
      });
      const docRef = { id: created.uid };
      await ensureAccountBalanceRecord(docRef.id, {
        availableBalance: availableCalc,
        totalPaid: Math.max(0, creditsCalc + debitsCalc),
        totalDue: 0,
        monthlyDue: 0,
        reservedAmount: 0,
        paymentScheduleId: null,
      });
      setActiveClientId(docRef.id);
      resetNewClientForm();
      setClientWorkspaceTab('records');
      toast.success('Customer created successfully.', {
        description:
          created.welcomeMail === 'sent'
            ? `A link to choose a password was emailed to ${newClient.email}.`
            : 'The welcome email was not sent. The customer can use "Forgot password?" on the sign-in page to set a password.',
      });
    } catch (error) {
      console.error('Failed to create customer', error);
      toast.error(error instanceof Error && error.message ? error.message : 'Could not create customer. Please try again.');
    }
  };

  const createClientSchedule = async () => {
    const errors: Record<string, string> = {};
    if (!scheduleForm.clientId) errors.clientId = 'Please select a customer.';
    if (!scheduleForm.propertyId) errors.propertyId = 'Please select a property.';
    else if (scheduleDownPct === null) errors.downPayment = `Enter a down payment from 0 up to ${formatPeso(scheduleRemaining)}.`;
    if (Object.keys(errors).length > 0) {
      setSchedErrors(errors);
      return;
    }
    setSchedErrors({});
    const customer = clients.find((client) => client.id === scheduleForm.clientId);
    const property = properties.find((entry) => entry.id === scheduleForm.propertyId);
    if (!customer || !property) {
      toast.error('Selected customer or property could not be found.');
      return;
    }

    const convertingQuotation = convertingQuotationId
      ? quotations.find((quotation) => quotation.id === convertingQuotationId)
      : null;
    const sourceQuotationId =
      convertingQuotation &&
      !convertingQuotation.convertedToScheduleId &&
      convertingQuotation.customerId === customer.id &&
      convertingQuotation.propertyId === property.id
        ? convertingQuotation.id
        : null;

    setIsCreatingSchedule(true);
    try {
      const schedRef = await addDoc(collection(db, 'pendingApprovals'), {
        type: 'payment_schedule',
        status: 'pending',
        submittedBy: currentUser.id,
        submittedByName: currentUser.name,
        submittedByRole: 'accountant',
        submittedAt: new Date().toISOString(),
        summary: `Payment schedule for ${customer.name} — ${property.name}`,
        clientName: customer.name,
        data: {
          customerId: customer.id,
          customerName: customer.name,
          customerEmail: customer.email,
          propertyId: property.id,
          propertyName: property.name,
          propertyType: property.type,
          totalPrice: property.price,
          downPaymentAmount: Number(scheduleForm.downPaymentAmount),
          downPaymentPercentage: scheduleDownPct,
          interestRate: Number(scheduleForm.interestRate),
          termMonths: Number(scheduleForm.termMonths),
          startDate: scheduleForm.startDate,
          createdBy: currentUser.id,
          createdByName: currentUser.name,
          sourceQuotationId,
        },
      });
      const scheduleResult = await carryOutOwnSubmission(schedRef.id);
      setActiveClientId(customer.id);
      resetScheduleForm(customer.id);
      setClientWorkspaceTab('schedules');
      reportCarriedOut(scheduleResult, 'Payment schedule created.');
      setConvertingQuotationId(null);
    } catch (error) {
      console.error('Failed to create payment schedule', error);
      toast.error('Could not create the payment schedule. Please try again.');
    } finally {
      setIsCreatingSchedule(false);
    }
  };

  const createQuotationFromForm = async () => {
    const errors: Record<string, string> = {};
    if (!quotationForm.clientId) errors.clientId = 'Please select a customer.';
    if (!quotationForm.propertyId) errors.propertyId = 'Please select a property.';
    else if (quotationDownPct === null) errors.downPayment = `Enter a down payment from 0 up to ${formatPeso(quotationProperty?.price ?? 0)}.`;
    if (Object.keys(errors).length > 0) {
      setQuotErrors(errors);
      return;
    }
    setQuotErrors({});
    const customer = clients.find((client) => client.id === quotationForm.clientId);
    const property = properties.find((entry) => entry.id === quotationForm.propertyId);
    if (!customer || !property) {
      toast.error('Selected customer or property could not be found.');
      return;
    }

    setIsCreatingQuotation(true);
    try {
      await createQuotation({
        customerId: customer.id,
        customerName: customer.name,
        customerEmail: customer.email,
        propertyId: property.id,
        propertyName: property.name,
        propertyType: property.type,
        totalPrice: property.price,
        downPaymentAmount: Number(quotationForm.downPaymentAmount),
        interestRate: Number(quotationForm.interestRate),
        termMonths: Number(quotationForm.termMonths),
        notes: quotationForm.notes,
        createdBy: currentUser.id,
        createdByName: currentUser.name,
      });
      setActiveClientId(customer.id);
      resetQuotationForm(customer.id);
      setClientWorkspaceTab('schedules');
      toast.success('Quotation sent to customer.');
    } catch (error) {
      console.error('Failed to create quotation', error);
      toast.error(error instanceof Error ? error.message : 'Could not create the quotation. Please try again.');
    } finally {
      setIsCreatingQuotation(false);
    }
  };

  const convertQuotationToSchedule = (quotation: QuotationRecord) => {
    setScheduleForm(buildScheduleInputFromQuotation(quotation));
    setConvertingQuotationId(quotation.id);
    setActiveClientId(quotation.customerId);
    setActiveQuickAction('schedule');
    setClientWorkspaceTab('actions');
  };

  const recalculateSchedule = (schedule: PaymentScheduleRecord) => {
    setRecalcTarget(schedule);
    setRecalcForm({
      interestRate: String(schedule.interestRate),
      termMonths: String(schedule.termMonths),
      startDate: schedule.startDate.toISOString().split('T')[0],
    });
    setRecalcDialogOpen(true);
  };

  const handleRecalcSubmit = async () => {
    if (!recalcTarget) return;
    const interestRate = Number(recalcForm.interestRate);
    const termMonths = Number(recalcForm.termMonths);
    if (!Number.isFinite(interestRate) || interestRate < 0) {
      toast.error('Interest rate must be a valid non-negative number.');
      return;
    }
    if (!Number.isFinite(termMonths) || termMonths <= 0 || !Number.isInteger(termMonths)) {
      toast.error('Term must be a positive whole number of months.');
      return;
    }
    setRecalcDialogOpen(false);
    setRecalculatingScheduleId(recalcTarget.id);
    try {
      await recalculatePaymentScheduleRecord({
        scheduleId: recalcTarget.id,
        interestRate,
        termMonths,
        startDate: recalcForm.startDate,
      });
      toast.success('Payment schedule recalculated successfully.');
    } catch (error) {
      console.error('Failed to recalculate payment schedule', error);
      toast.error('Could not recalculate the payment schedule. Please try again.');
    } finally {
      setRecalculatingScheduleId(null);
      setRecalcTarget(null);
    }
  };

  const accountantAppointments = appointments.filter((a) => {
    const dept = a.department ?? (a.type === 'Payment/Balance Consultation' ? 'accountant' : 'broker');
    return dept === 'accountant';
  });

  // Live queue vs history. `dismissedByStaff` drops a record from BOTH, which is what the
  // Remove button in the history panel sets -- a flag, not a delete, so the customer keeps
  // their copy (see `dismissInquiryForStaff`). All three lists are fed by live `onSnapshot`
  // listeners, so a removal round-trips back through the listener and needs no local patching.
  const visibleInquiries = inquiries.filter((i) => !i.dismissedByStaff);
  const liveInquiries = visibleInquiries.filter((i) => i.status !== 'Resolved');
  const historyInquiries = visibleInquiries.filter((i) => i.status === 'Resolved');

  const visibleAccountantAppointments = accountantAppointments.filter((a) => !a.dismissedByStaff);
  const liveAccountantAppointments = visibleAccountantAppointments.filter(
    (a) => a.status !== 'Completed' && a.status !== 'Cancelled'
  );
  const historyAccountantAppointments = visibleAccountantAppointments.filter(
    (a) => a.status === 'Completed' || a.status === 'Cancelled'
  );

  // The request a clicked notification is about (src/lib/notificationFocus.ts). Shown in its own
  // card at the top whatever its status, so a cancelled one -- which lives in the history panel --
  // is still the first thing on the page.
  const [focusedRequestId, setFocusedRequestId] = useState<string | null>(null);
  useEffect(() => {
    if (currentPage !== 'documents') return;
    const id = takeNotificationFocus('document_request');
    if (id) setFocusedRequestId(id);
  }, [currentPage]);
  const focusedRequest = focusedRequestId ? documentRequests.find((d) => d.id === focusedRequestId) ?? null : null;

  const visibleDocumentRequests = documentRequests.filter((d) => !d.dismissedByStaff);
  const liveDocumentRequests = visibleDocumentRequests.filter(
    (d) => d.status === 'requested' || d.status === 'approved'
  );
  const historyDocumentRequests = visibleDocumentRequests.filter(
    (d) => d.status === 'delivered' || d.status === 'rejected' || d.status === 'cancelled' || d.status === 'unknown'
  );

  /**
   * The accountant's surface is the only financial one, and it is also the one most likely to be
   * EMPTY: `transactions` and `paymentSchedules` have never had a document written in production.
   * Each chart below therefore carries an empty note that says so plainly rather than drawing bare
   * axes, which would look authoritative and mean nothing. Derived from already-streamed records.
   */
  const analytics = useMemo(
    () => ({
      paymentsTrend: monthlyTotal(
        financialTransactions,
        (t) => t.createdAt ?? t.processedAt,
        (t) => (t.type === 'payment' ? Number(t.amount) : 0)
      ),
      transactionsByType: countBy(financialTransactions, (t) => t.type),
      transactionsByStatus: countBy(financialTransactions, (t) => t.status),
      quotationsByStatus: countBy(quotations, (q) => q.status, { order: STATUS_ORDER.quotation }),
      docRequestsByStatus: countBy(documentRequests, (d) => d.status, {
        order: STATUS_ORDER.documentRequest,
      }),
      propertiesByStatus: countBy(properties, (p) => p.status, { order: STATUS_ORDER.property }),
      transactionsTrend: monthlyTrend(
        financialTransactions,
        (t) => t.createdAt ?? t.processedAt
      ),
    }),
    [financialTransactions, quotations, documentRequests, properties]
  );

  if (currentPage === 'appointments') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Accountant"
          title="Appointment Requests"
          description="Payment/Balance consultations assigned to accountants."
        />

        <div className="space-y-4">
          {liveAccountantAppointments.map((appointment) => (
            <Card key={appointment.id}>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{appointment.clientName}</h2>
                      <DomainStatus domain="appointment" status={appointment.status} />
                    </div>
                    <p className="text-sm text-muted-foreground">{appointment.clientEmail}</p>
                    <p className="text-sm text-muted-foreground">
                      <span className="figure">{formatDate(appointment.date)}</span> at {formatAppointmentTime(appointment.time)} · {appointment.type}
                    </p>
                    {appointment.notes ? (
                      <p className="text-sm text-muted-foreground">Notes: {appointment.notes}</p>
                    ) : null}
                    <RecordDates record={appointment} />
                    {appointment.contact ? (
                      <p className="text-sm text-muted-foreground">Contact: {appointment.contact}</p>
                    ) : null}
                    {appointment.responseNote ? (
                      <p className="text-sm text-muted-foreground">Response: {appointment.responseNote}</p>
                    ) : null}
                    {/* Team QA 2026-10-25: reply back and forth with the customer, one turn at a time. */}
                    <ReplyThread kind="appointments" record={appointment} viewer="staff" author={{ id: currentUser.id, name: currentUser.name }} />
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {appointment.status === 'Pending' ? (
                      <>
                        <Button
                          size="sm"
                          disabled={isPending(appointment.id)}
                          onClick={() => {
                            void guard(appointment.id, {
                              optimistic: () =>
                                setAppointments((prev) =>
                                  prev.map((a) =>
                                    a.id === appointment.id
                                      ? { ...a, status: 'Confirmed', responseNote: 'Confirmed by accountant' }
                                      : a
                                  )
                                ),
                              rollback: () =>
                                setAppointments((prev) =>
                                  prev.map((a) =>
                                    a.id === appointment.id
                                      ? { ...a, status: appointment.status, responseNote: appointment.responseNote }
                                      : a
                                  )
                                ),
                              write: async () => {
                                if (appointment.persisted === false) return;
                                await updateAppointmentStatus(appointment.id, 'Confirmed', 'Confirmed by accountant', { notifyUid: appointment.userId, propertyName: appointment.propertyName, date: appointment.date });
                              },
                              errorMessage: 'Could not confirm that appointment. Please try again.',
                            });
                          }}
                        >
                          Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isPending(appointment.id)}
                          onClick={() => {
                            void guard(appointment.id, {
                              optimistic: () =>
                                setAppointments((prev) =>
                                  prev.map((a) =>
                                    a.id === appointment.id
                                      ? { ...a, status: 'Cancelled', responseNote: 'Declined by accountant' }
                                      : a
                                  )
                                ),
                              rollback: () =>
                                setAppointments((prev) =>
                                  prev.map((a) =>
                                    a.id === appointment.id
                                      ? { ...a, status: appointment.status, responseNote: appointment.responseNote }
                                      : a
                                  )
                                ),
                              write: async () => {
                                if (appointment.persisted === false) return;
                                await updateAppointmentStatus(appointment.id, 'Cancelled', 'Declined by accountant', { notifyUid: appointment.userId, propertyName: appointment.propertyName, date: appointment.date });
                              },
                              errorMessage: 'Could not decline that appointment. Please try again.',
                            });
                          }}
                        >
                          Decline
                        </Button>
                        <TransferMenu kind="appointment" record={appointment} onMoved={() => setAppointments((prev) => prev.filter((a) => a.id !== appointment.id))} />
                      </>
                    ) : null}
                    {/* A confirmed accountant consultation had NO action at all, so it sat in
                        the live queue forever and never reached the history panel -- the broker
                        surface has had this button since it shipped (`BrokerDashboard.tsx`,
                        "Mark Complete"). Same call, same notify payload, so the customer sees
                        the same thing whichever department they booked with. */}
                    {appointment.status === 'Confirmed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending(appointment.id) || !appointmentDayReached(appointment.date)}
                        title={appointmentDayReached(appointment.date) ? undefined : "Available from the appointment day"}
                        onClick={() => {
                          void guard(appointment.id, {
                            optimistic: () =>
                              setAppointments((prev) =>
                                prev.map((a) =>
                                  a.id === appointment.id
                                    ? { ...a, status: 'Completed', responseNote: 'Completed' }
                                    : a
                                )
                              ),
                            rollback: () =>
                              setAppointments((prev) =>
                                prev.map((a) =>
                                  a.id === appointment.id
                                    ? { ...a, status: appointment.status, responseNote: appointment.responseNote }
                                    : a
                                )
                              ),
                            write: async () => {
                              if (appointment.persisted === false) return;
                              await updateAppointmentStatus(appointment.id, 'Completed', 'Completed', { notifyUid: appointment.userId, propertyName: appointment.propertyName, date: appointment.date });
                            },
                            errorMessage: 'Could not complete that appointment. Please try again.',
                          });
                        }}
                      >
                        Mark Complete
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <HistoryPanel
          title="Past appointments"
          description="Completed and cancelled consultations. Removing one clears it from this list only."
          items={historyAccountantAppointments}
          getKey={(a) => a.id}
          getStatus={(a) => a.status}
          getSearchText={(a) =>
            [a.clientName, a.clientEmail, a.propertyName, a.type, a.date, a.notes, a.responseNote]
              .filter(Boolean)
              .join(" ")
          }
          emptyIcon={CalendarClock}
          emptyTitle="No past appointments yet."
          emptyHint="An appointment moves here once it is completed or cancelled."
          onRemove={(a) => {
            dismissAppointmentForStaff(a.id).catch((error) => {
              console.error("Failed to remove appointment from history", error);
              toast.error("Could not remove that appointment. Please try again.");
            });
          }}
          renderItem={(a) => (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{a.clientName}</span>
                <DomainStatus domain="appointment" status={a.status} />
              </div>
              <p className="text-sm text-muted-foreground">{a.clientEmail}</p>
              <p className="text-sm">
                <span className="figure">{formatDate(a.date)}</span> at {formatAppointmentTime(a.time)} — {a.type}
              </p>
              {a.responseNote ? (
                <p className="text-xs text-muted-foreground">Note: {a.responseNote}</p>
              ) : null}
            </div>
          )}
        />
      </div>
    );
  }

  if (currentPage === 'clients') {
    const activeClientRecentTransactions = newestFirst(activeClientTransactions).slice(0, 3);
    const activeClientRecentSchedules = activeClientSchedules.slice(0, 2);

    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Accountant"
          title="Customer Financial Management"
          description="Keep customer records, transactions, and payment schedules organized in one workspace. Archive a customer account to block sign-in while preserving their financial history."
          actions={
            <>
              <ExportAllStatementsButton
                exportedBy={currentUser.name}
                build={() =>
                  clients.map((client) =>
                    buildStatement({
                      customerName: client.name,
                      customerEmail: client.email,
                      balance: accountBalanceByClient.get(client.id) ?? null,
                      transactions: financialTransactions.filter((transaction) => transaction.customerId === client.id),
                      schedules: paymentSchedules.filter((schedule) => schedule.customerId === client.id),
                    }),
                  )
                }
              />
              <Button variant="outline" onClick={() => setClientWorkspaceTab('records')}>
                Customer Records
              </Button>
              <Button onClick={() => openQuickAction('client')}>
                <Plus className="mr-2 h-4 w-4" />
                Create New Customer
              </Button>
            </>
          }
        />

        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Customers</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="figure text-2xl font-bold">{customerTally.total}</div>
              <p className="text-xs text-muted-foreground">
                Total · <span className="figure">{customerTally.active}</span> active, <span className="figure">{customerTally.archived}</span> archived
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Available Balance</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatPeso(totalAvailableBalance)}</div>
              <p className="text-xs text-muted-foreground">Net available across customer accounts</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Outstanding Due</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatPeso(totalOutstandingDue)}</div>
              <p className="text-xs text-muted-foreground">Active payment schedule obligations</p>
            </CardContent>
          </Card>
          <Card
            className={overdueScheduleCount > 0 ? 'cursor-pointer border-red-200 transition hover:border-red-400 hover:shadow-sm' : ''}
            onClick={() => {
              if (overdueScheduleCount === 0) return;
              setClientWorkspaceTab('schedules');
              setShowOnlyOverdueSchedules(true);
            }}
          >
            <CardHeader className="pb-2">
              <CardTitle className={`text-sm ${overdueScheduleCount > 0 ? 'text-destructive' : ''}`}>
                Overdue Schedules
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-bold ${overdueScheduleCount > 0 ? 'text-destructive' : ''}`}>
                {overdueScheduleCount}
              </div>
              <p className="text-xs text-muted-foreground">
                {overdueScheduleCount > 0 ? 'Click to view overdue schedules' : 'No overdue schedules'}
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="mb-6 overflow-hidden border-border/80">
          {activeClient ? (
            <>
              <CardHeader className="border-b bg-muted/30">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div className="space-y-1">
                    <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
                      Active Customer
                    </p>
                    <CardTitle className="text-2xl">{activeClient.name}</CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {activeClient.email || 'No email'} / {activeClient.phone || activeClient.contact || 'No phone'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {/* Respondent feedback 2026-10-27 (item 19): this customer's statement, after confirming it's you. */}
                    <ExportStatementButton
                      customerName={activeClient.name}
                      customerEmail={activeClient.email}
                      balance={activeClientBalance}
                      transactions={activeClientTransactions}
                      schedules={activeClientSchedules}
                      exportedBy={currentUser.name}
                    />
                    <Button variant="outline" onClick={() => openClientDetail(activeClient)}>
                      <Edit className="mr-2 h-4 w-4" />
                      View / Edit Details
                    </Button>
                    <Button variant="outline" onClick={() => openQuickAction('transaction', activeClient.id)}>
                      Record Transaction
                    </Button>
                    <Button onClick={() => openQuickAction('schedule', activeClient.id)}>
                      Create Schedule
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="py-6">
                <div className="space-y-6">
                  <div className="flex flex-wrap gap-3 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-[10.5rem]">
                    <div className="rounded-surface border bg-background p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Available</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">
                        {formatPeso(activeClientBalance?.availableBalance ?? activeClient.available ?? activeClient.balance)}
                      </p>
                    </div>
                    <div className="rounded-surface border bg-background p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Reserved</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">{formatPeso(activeClientBalance?.reservedAmount ?? 0)}</p>
                    </div>
                    <div className="rounded-surface border bg-background p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Total Due</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">{formatPeso(activeClientBalance?.totalDue ?? 0)}</p>
                    </div>
                    <div className="rounded-surface border bg-background p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Monthly Due</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">{formatPeso(activeClientBalance?.monthlyDue ?? 0)}</p>
                    </div>
                    <div className="rounded-surface border bg-background p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Next Due</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">
                        <span className="figure">{formatDate(activeClientBalance?.nextPaymentDate ?? null)}</span>
                      </p>
                    </div>
                  </div>

                  {/* Team QA 2026-10-22: a grid left holes under every short card, and the snapshot sat
                      alone in a second column. Columns pack the cards top to bottom instead. */}
                  <div className="columns-[15rem] gap-4 [&>*]:mb-4 [&>*]:break-inside-avoid">
                    <div className="rounded-surface border bg-muted/20 p-5">
                      <p className="text-sm font-semibold">Customer Snapshot</p>
                      <div className="mt-4 space-y-4 text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Status</span>
                          <DomainStatus domain="account" status={activeClient.status} />
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Join Date</span>
                          <span className="figure font-medium">{formatDate(activeClient.joinDate)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Credits</span>
                          <span className="font-medium">{formatPeso(activeClient.credits ?? 0)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Debits</span>
                          <span className="font-medium">{formatPeso(Math.abs(activeClient.debits ?? 0))}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Base Balance</span>
                          <span className="font-medium">{formatPeso(activeClient.balance)}</span>
                        </div>
                      </div>
                    </div>

                    <SchedulePaymentDialog
                      schedule={payingSchedule}
                      customerName={activeClient.name}
                      defaultReference={generateTransactionReferenceNumber()}
                      defaultDate={new Date().toLocaleDateString('en-CA')}
                      title={payingSchedule ? schedulePaymentLabel(financialTransactions, payingSchedule.customerId, payingSchedule.propertyId, new Date().toLocaleDateString('en-CA')) : undefined}
                      saving={isRecordingSchedulePayment}
                      onOpenChange={(open) => { if (!open) setPayingSchedule(null); }}
                      onSubmit={(input) => void recordSchedulePayment(input)}
                    />
                    <ScheduleTransferDialog
                      schedule={transferringSchedule}
                      fromName={activeClient.name}
                      customers={clients
                        .filter((c) => c.id !== activeClient.id && !c.archived)
                        .map((c) => ({ id: c.id, name: c.name, email: c.email }))}
                      saving={!!transferringSchedule && changingScheduleId === transferringSchedule.id}
                      onOpenChange={(open) => { if (!open) setTransferringSchedule(null); }}
                      onSubmit={(to) => transferringSchedule && void submitScheduleChange('property_transfer', transferringSchedule, to)}
                    />
                    <div className="rounded-surface border p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-sm font-semibold">Linked Schedules</p>
                        <Badge variant="secondary">{activeClientSchedules.length}</Badge>
                      </div>
                      {activeClientRecentSchedules.length === 0 ? (
                        <EmptyState compact icon={CalendarClock} title="No payment schedules linked yet." />
                      ) : (
                        <div className="space-y-3">
                          {activeClientRecentSchedules.map((schedule) => (
                            <div key={schedule.id} className="rounded-control border bg-muted/20 p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-medium">
                                  {schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId)}
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  <DomainStatus
                                    domain="schedule"
                                    status={isScheduleOverdue(schedule) ? 'overdue' : 'active'}
                                    label={isScheduleOverdue(schedule) ? 'Overdue' : 'Active'}
                                  />
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => sendPaymentReminder(schedule)}
                                    disabled={sendingReminderFor === schedule.id}
                                  >
                                    <Bell className="h-3 w-3 mr-1" />
                                    {sendingReminderFor === schedule.id ? 'Sending…' : 'Remind'}
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => setPayingSchedule(schedule)}
                                    disabled={!currentDuePeriod(schedule.payments)}
                                  >
                                    {schedulePaymentLabel(financialTransactions, schedule.customerId, schedule.propertyId, new Date().toLocaleDateString('en-CA'))}
                                  </Button>
                                </div>
                              </div>
                              <p className="mt-2 text-xs text-muted-foreground">
                                Monthly {formatPeso(schedule.monthlyAmortization)} / Total due{' '}
                                {formatPeso(schedule.totalAmountPayable)}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  disabled={changingScheduleId === schedule.id}
                                  onClick={() => setTransferringSchedule(schedule)}
                                >
                                  Transfer to another account
                                </Button>
                                <ConfirmDestructive
                                  title={`Unlink ${schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId)}?`}
                                  description={
                                    <>
                                      This cancels {activeClient.name}&apos;s payment schedule for non-payment and frees the house
                                      (Available, or Reserved while another customer still holds it). Payments already recorded stay in the ledger as history. The customer is
                                      notified.
                                    </>
                                  }
                                  confirmLabel="Unlink for non-payment"
                                  trigger={
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 px-2 text-xs text-destructive"
                                      disabled={changingScheduleId === schedule.id}
                                    >
                                      {changingScheduleId === schedule.id ? 'Saving…' : 'Unlink (non-payment)'}
                                    </Button>
                                  }
                                  onConfirm={() => void submitScheduleChange('schedule_cancellation', schedule)}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-surface border p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-sm font-semibold">Recent Transactions</p>
                        <Badge variant="secondary">{activeClientTransactions.length}</Badge>
                      </div>
                      {activeClientRecentTransactions.length === 0 ? (
                        <EmptyState compact icon={Receipt} title="No transactions recorded yet." />
                      ) : (
                        <div className="space-y-3">
                          {activeClientRecentTransactions.map((transaction) => (
                            <div key={transaction.id} className="rounded-control border bg-muted/20 p-3">
                              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                                <div className="min-w-0 flex-1 basis-40">
                                  <p className="font-medium">{transaction.description}</p>
                                  <p className="text-xs text-muted-foreground">
                                    <span className="figure">{formatDate(transaction.recordedDate)}</span> / {transaction.referenceNumber ?? 'No reference'}
                                  </p>
                                  {transaction.status === 'completed' ? (
                                    <div className="mt-2 flex flex-wrap gap-2">
                                      <Button size="sm" variant="outline" onClick={() => { setVoidTarget(transaction); setVoidReason(''); setVoidThenEdit(true); }}>Edit</Button>
                                      <Button size="sm" variant="outline" onClick={() => { setVoidTarget(transaction); setVoidReason(''); setVoidThenEdit(false); }}>Void</Button>
                                    </div>
                                  ) : transaction.status === 'voided' ? (
                                    <p className="mt-1 text-xs text-destructive">Voided{transaction.voidReason ? `: ${transaction.voidReason}` : ''}</p>
                                  ) : null}
                                </div>
                                <p
                                  className={`figure shrink-0 whitespace-nowrap text-sm font-semibold ${
                                    transaction.amount >= 0 ? 'text-foreground' : 'text-destructive'
                                  }`}
                                >
                                  {transaction.amount >= 0 ? '+' : '-'}
                                  {formatPeso(Math.abs(transaction.amount))}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-surface border p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-sm font-semibold">Quotations</p>
                        <Badge variant="secondary">{activeClientQuotations.length}</Badge>
                      </div>
                      {activeClientQuotations.length === 0 ? (
                        <EmptyState compact icon={FileSpreadsheet} title="No quotations sent yet." />
                      ) : (
                        <div className="space-y-3">
                          {activeClientQuotations.slice(0, 2).map((quotation) => {
                            const expired = isQuotationExpired(quotation);
                            const statusLabel = expired
                              ? 'Expired'
                              : quotation.status === 'sent'
                                ? 'Sent'
                                : quotation.status === 'accepted'
                                  ? 'Accepted'
                                  : 'Declined';
                            return (
                              <div key={quotation.id} className="rounded-control border bg-muted/20 p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="font-medium">
                                    {quotation.propertyName ?? getPropertyDisplayName(quotation.propertyId)}
                                  </p>
                                  <DomainStatus
                                    domain="quotation"
                                    status={expired ? 'expired' : quotation.status}
                                    label={statusLabel}
                                  />
                                </div>
                                <p className="mt-2 text-xs text-muted-foreground">
                                  Est. monthly {formatPeso(quotation.estimatedMonthlyAmortization)} / Valid until{' '}
                                  <span className="figure">{formatDate(quotation.validUntil)}</span>
                                </p>
                                {quotation.status === 'accepted' && !quotation.convertedToScheduleId && !expired ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="mt-2 h-7 px-2 text-xs"
                                    onClick={() => convertQuotationToSchedule(quotation)}
                                  >
                                    Convert to Payment Schedule
                                  </Button>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="rounded-surface border p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-sm font-semibold">Inquiry History</p>
                        <Badge variant="secondary">{activeClientInquiries.length}</Badge>
                      </div>
                      {activeClientInquiries.length === 0 ? (
                        <EmptyState compact icon={MessageSquare} title="No inquiries from this customer." />
                      ) : (
                        <ul className="space-y-3">
                          {activeClientInquiries.slice(0, 5).map((inquiry) => (
                            <li key={inquiry.id} className="rounded-control border bg-muted/20 p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-medium">{inquiry.propertyName || 'General inquiry'}</p>
                                <DomainStatus domain="inquiry" status={inquiry.status} />
                              </div>
                              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{inquiry.message}</p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                <span className="figure">{formatDate(inquiry.date)}</span> · {DEPARTMENT_LABEL[inquiry.department ?? 'broker']}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-surface border p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-sm font-semibold">Appointment History</p>
                        <Badge variant="secondary">{activeClientAppointments.length}</Badge>
                      </div>
                      {activeClientAppointments.length === 0 ? (
                        <EmptyState compact icon={CalendarClock} title="No appointments for this customer." />
                      ) : (
                        <ul className="space-y-3">
                          {activeClientAppointments.slice(0, 5).map((appointment) => (
                            <li key={appointment.id} className="rounded-control border bg-muted/20 p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-medium">{appointment.type}</p>
                                <DomainStatus domain="appointment" status={appointment.status} />
                              </div>
                              <p className="mt-1 text-xs text-muted-foreground">
                                <span className="figure">{formatDate(appointment.date)}{appointment.time ? ` ${appointment.time}` : ''}</span>
                                {appointment.propertyName ? ` · ${appointment.propertyName}` : ''}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>

              </CardContent>
            </>
          ) : (
            <CardContent className="py-10">
              <div className="rounded-surface border border-dashed p-8 text-center">
                <p className="text-base font-semibold">No active customer selected</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Pick a customer from Customer Records or start a quick action to keep one customer in focus.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Button variant="outline" onClick={() => setClientWorkspaceTab('records')}>
                    Open Customer Records
                  </Button>
                  <Button onClick={() => openQuickAction('transaction')}>
                    Record Transaction
                  </Button>
                </div>
              </div>
            </CardContent>
          )}
        </Card>

        <Dialog open={voidTarget !== null} onOpenChange={(open) => { if (!open && !isVoiding) setVoidTarget(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{voidThenEdit ? 'Edit this transaction?' : 'Void this transaction?'}</DialogTitle>
              <DialogDescription>
                {voidTarget
                  ? `${voidTarget.description} (${formatPeso(Math.abs(voidTarget.amount))}) stays in the ledger marked voided, and its effect on the balance is reversed.${voidThenEdit ? ' You then record the corrected transaction.' : ''}`
                  : null}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="void-reason">Reason *</Label>
              <Input id="void-reason" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="Entered twice" className={FIELD_CLASS} />
            </div>
            <DialogFooter>
              <Button variant="outline" disabled={isVoiding} onClick={() => setVoidTarget(null)}>Keep it</Button>
              <Button variant="destructive" disabled={isVoiding || !voidReason.trim()} onClick={voidTransaction}>
                {isVoiding ? 'Saving...' : voidThenEdit ? 'Void and re-record' : 'Void'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Tabs
          value={workspaceTabShown(clientWorkspaceTab)}
          onValueChange={(value) => setClientWorkspaceTab(value as ClientWorkspaceTab)}
          className="space-y-6"
        >
          <TabsList className="grid h-auto w-full grid-cols-3 gap-2 rounded-surface bg-muted p-2">
            {CLIENT_WORKSPACE_TABS.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="rounded-control px-3 py-2 text-sm">
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="records" className="space-y-6">
            <div>
              <Card>
                <CardHeader>
                  <CardTitle className={SECTION_HEADER_TITLE_CLASS}>Overdue Watchlist</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Prioritize follow-up on customers with unpaid due dates.
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  {overdueWatchlist.length === 0 ? (
                    <div className="rounded-surface border border-dashed p-6 text-sm text-muted-foreground">
                      No overdue schedules right now.
                    </div>
                  ) : (
                    overdueWatchlist.map((schedule) => (
                      <div key={schedule.id} className="rounded-surface border p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <p className="font-medium">
                              {schedule.customerName ?? getClientDisplayName(schedule.customerId)}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId)}
                            </p>
                            <p className="mt-2 text-xs text-muted-foreground">
                              Monthly {formatPeso(schedule.monthlyAmortization)} / Next due{' '}
                              <span className="figure">
                                {formatDate(
                                  schedule.payments.find((payment) => payment.status !== 'paid')?.dueDate ?? null
                                )}
                              </span>
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <DomainStatus domain="schedule" status="overdue" label="Overdue" />
                            <Button
                              variant="outline"
                              onClick={() => {
                                setActiveClientId(schedule.customerId);
                                setClientWorkspaceTab('schedules');
                              }}
                            >
                              Review
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="records">
            <Card>
              <CardHeader className="flex flex-col gap-4 border-b bg-muted/20 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-1">
                  <CardTitle className={SECTION_HEADER_TITLE_CLASS}>Customer Records</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Compact list for scanning balances first, with full details moved into a side sheet.
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                  <Input
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Search by name, email or phone"
                    className={`sm:w-72 ${FIELD_CLASS}`}
                  />
                  <Button onClick={() => openQuickAction('client')}>
                    <Plus className="mr-2 h-4 w-4" />
                    Create Customer
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="mb-4 flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                  <p>
                    Showing {filteredClients.length} of {clients.length} clients
                  </p>
                  <p>Selected customer details open in a side panel.</p>
                </div>
                <div className="overflow-hidden rounded-surface border">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>Email / Phone</TableHead>
                          <TableHead>Available</TableHead>
                          <TableHead>Total Due</TableHead>
                          <TableHead>Monthly Due</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Join Date</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredClients.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                              No customers match the current search.
                            </TableCell>
                          </TableRow>
                        ) : (
                          pageOf(filteredClients, clientsPage, LIST_PAGE_SIZE).rows.map((client) => {
                            const clientBalance = accountBalanceByClient.get(client.id);
                            return (
                              <TableRow
                                key={client.id}
                                data-state={activeClientId === client.id ? 'selected' : undefined}
                              >
                                <TableCell>
                                  <button
                                    type="button"
                                    className="text-left"
                                    onClick={() => openClientDetail(client)}
                                  >
                                    <span className="block font-medium">{client.name}</span>
                                    <span className="block text-xs text-muted-foreground">
                                      {client.contact || 'No alternate contact'}
                                    </span>
                                  </button>
                                </TableCell>
                                <TableCell>
                                  <div className="space-y-1">
                                    <p>{client.email || 'No email'}</p>
                                    <p className="text-xs text-muted-foreground">{client.phone || 'No phone'}</p>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  {formatPeso(
                                    clientBalance?.availableBalance ?? client.available ?? client.balance
                                  )}
                                </TableCell>
                                <TableCell>{formatPeso(clientBalance?.totalDue ?? 0)}</TableCell>
                                <TableCell>{formatPeso(clientBalance?.monthlyDue ?? 0)}</TableCell>
                                <TableCell>
                                  <DomainStatus domain="account" status={client.status} />
                                </TableCell>
                                <TableCell>
                                  <span className="figure">{formatDate(client.joinDate)}</span>
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex justify-end gap-2">
                                    <Button size="sm" variant="outline" onClick={() => openClientDetail(client)}>
                                      <Edit className="mr-2 h-4 w-4" />
                                      View / Edit
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => toggleArchiveClient(client.id, client.archived ?? false)}
                                    >
                                      {client.archived ? 'Restore' : 'Archive'}
                                    </Button>
                                    {client.archived ? (
                                      <ConfirmDestructive
                                        title="Delete this customer permanently?"
                                        description={
                                          <>
                                            This deletes {client.name}&apos;s sign-in account and customer record. It cannot be
                                            undone. Their transactions, payment schedule, appointments and inquiries are kept
                                            as company records.
                                          </>
                                        }
                                        confirmLabel="Delete permanently"
                                        trigger={
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            aria-label={`Delete ${client.name} permanently`}
                                            className="text-destructive"
                                            disabled={isPending(`delete-client-${client.id}`)}
                                          >
                                            <Trash2 className="mr-1 h-4 w-4" />
                                            Delete
                                          </Button>
                                        }
                                        onConfirm={() => void deleteArchivedClient(client.id)}
                                      />
                                    ) : null}
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <Pager view={pageOf(filteredClients, clientsPage, LIST_PAGE_SIZE)} onPage={setClientsPage} />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="transactions">
            <Card>
              <CardHeader className="flex flex-col gap-4 border-b bg-muted/20 xl:flex-row xl:items-end xl:justify-between">
                <div className="space-y-1">
                  <CardTitle className={SECTION_HEADER_TITLE_CLASS}>Transaction Ledger</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Filter payment activity separately from schedules and customer editing.
                  </p>
                </div>
                <Button onClick={() => openQuickAction('transaction')}>
                  <Plus className="mr-2 h-4 w-4" />
                  Record Transaction
                </Button>
              </CardHeader>
              <CardContent className="space-y-5 pt-6">
                <div className="grid gap-3 rounded-surface border bg-muted/20 p-4 md:grid-cols-2 xl:grid-cols-4">
                  <Input
                    value={transactionSearch}
                    onChange={(e) => setTransactionSearch(e.target.value)}
                    placeholder="Search reservation fee or TXN-20260415-ABC12"
                    className={FIELD_CLASS}
                  />
                  <Select value={transactionTypeFilter} onValueChange={(v) => setTransactionTypeFilter(v as 'all' | FinancialTransactionType)}>
                    <SelectTrigger aria-label="Transaction type" className="w-full">
                      <SelectValue placeholder="All types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All types</SelectItem>
                      <SelectItem value="payment">Payment</SelectItem>
                      <SelectItem value="reservation">Reservation</SelectItem>
                      <SelectItem value="refund">Refund</SelectItem>
                      <SelectItem value="adjustment">Adjustment</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={transactionStatusFilter} onValueChange={(v) => setTransactionStatusFilter(v as 'all' | FinancialTransactionStatus)}>
                    <SelectTrigger aria-label="Transaction status" className="w-full">
                      <SelectValue placeholder="All statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="rounded-control border bg-background px-3 py-2 text-sm text-muted-foreground">
                    {filteredFinancialTransactions.length} matching transactions
                  </div>
                </div>

                <SubmittedForApproval
                  submissions={visibleSubmissions(mySubmissions, 'financial_transaction', Date.now())}
                  formatDate={formatDate}
                  onFinish={finishSaving}
                />

                {filteredFinancialTransactions.length === 0 ? (
                  <div className="rounded-surface border border-dashed p-8 text-center text-sm text-muted-foreground">
                    No transactions match the current filters.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pageOf(filteredFinancialTransactions, transactionsPage, LIST_PAGE_SIZE).rows.map((transaction) => (
                      <div key={transaction.id} className="rounded-surface border p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium">{transaction.description}</p>
                              <DomainStatus domain="transaction" status={transaction.status} />
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {transaction.customerName ??
                                getClientDisplayName(transaction.customerId, transaction.customerEmail)}
                              {transaction.propertyName ? ` / ${transaction.propertyName}` : ''}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Recorded <span className="figure">{formatDate(transaction.recordedDate)}</span> / Ref {transaction.referenceNumber ?? 'N/A'} /{' '}
                              {transaction.type}
                            </p>
                              {transaction.status === 'completed' ? (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  <Button size="sm" variant="outline" onClick={() => { setVoidTarget(transaction); setVoidReason(''); setVoidThenEdit(true); }}>Edit</Button>
                                  <Button size="sm" variant="outline" onClick={() => { setVoidTarget(transaction); setVoidReason(''); setVoidThenEdit(false); }}>Void</Button>
                                </div>
                              ) : transaction.status === 'voided' ? (
                                <p className="mt-1 text-xs text-destructive">Voided{transaction.voidReason ? `: ${transaction.voidReason}` : ''}</p>
                              ) : null}
                          </div>
                          <div className="text-left sm:text-right">
                            <p
                              className={`text-lg font-semibold ${
                                transaction.amount >= 0 ? 'text-foreground' : 'text-destructive'
                              }`}
                            >
                              {transaction.amount >= 0 ? '+' : '-'}
                              {formatPeso(Math.abs(transaction.amount))}
                            </p>
                            <p className="text-xs capitalize text-muted-foreground">
                              {transaction.paymentMethod ?? 'not-specified'}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                    <Pager view={pageOf(filteredFinancialTransactions, transactionsPage, LIST_PAGE_SIZE)} onPage={setTransactionsPage} />
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {progressTarget ? (
            <PurchaseProgressDialog
              open
              onOpenChange={(open) => {
                if (!open) setProgressTarget(null);
              }}
              {...progressTarget}
              staff={{ id: currentUser.id, name: currentUser.name }}
            />
          ) : null}

          <TabsContent value="transactions">
            <Card>
              <CardHeader className="flex flex-col gap-4 border-b bg-muted/20 xl:flex-row xl:items-end xl:justify-between">
                <div className="space-y-1">
                  <CardTitle className={SECTION_HEADER_TITLE_CLASS}>Payment Schedules</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Review payment plans without crowding the customer directory and transaction ledger.
                  </p>
                </div>
                <Button onClick={() => openQuickAction('schedule')}>
                  <Plus className="mr-2 h-4 w-4" />
                  Create Schedule
                </Button>
              </CardHeader>
              <CardContent className="space-y-5 pt-6">
                <div className="grid gap-3 rounded-surface border bg-muted/20 p-4 md:grid-cols-[minmax(0,1fr)_auto_auto]">
                  <Input
                    value={scheduleSearch}
                    onChange={(e) => setScheduleSearch(e.target.value)}
                    placeholder="Search by property or customer"
                    className={FIELD_CLASS}
                  />
                  <Button
                    variant={showOnlyOverdueSchedules ? 'default' : 'outline'}
                    onClick={() => setShowOnlyOverdueSchedules((prev) => !prev)}
                  >
                    {showOnlyOverdueSchedules ? 'Show All' : 'Overdue Only'}
                  </Button>
                  <div className="rounded-control border bg-background px-3 py-2 text-sm text-muted-foreground">
                    {filteredPaymentSchedules.length} matching schedules
                  </div>
                </div>

                <SubmittedForApproval
                  submissions={visibleSubmissions(mySubmissions, 'payment_schedule', Date.now())}
                  formatDate={formatDate}
                  onFinish={finishSaving}
                />

                {filteredPaymentSchedules.length === 0 ? (
                  <div className="rounded-surface border border-dashed p-8 text-center text-sm text-muted-foreground">
                    No payment schedules match the current filters.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pageOf(filteredPaymentSchedules, schedulesPage, SCHEDULE_PAGE_SIZE).rows.map((schedule) => (
                      <div key={schedule.id} className="rounded-surface border p-4">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-medium">
                                {schedule.customerName ?? getClientDisplayName(schedule.customerId)}
                              </p>
                              <DomainStatus
                                domain="schedule"
                                status={isScheduleOverdue(schedule) ? 'overdue' : 'active'}
                                label={isScheduleOverdue(schedule) ? 'Overdue' : 'Active'}
                              />
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId)} /{' '}
                              {schedule.termMonths} months
                            </p>
                            <div className="grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
                              <span>Monthly: {formatPeso(schedule.monthlyAmortization)}</span>
                              <span>Total due: {formatPeso(schedule.totalAmountPayable)}</span>
                              <span>Already paid: {formatPeso(schedule.amountAlreadyPaid ?? 0)}</span>
                              <span>
                                Next due:{' '}
                                <span className="figure">
                                  {formatDate(
                                    schedule.payments.find((payment) => payment.status !== 'paid')?.dueDate ?? null
                                  )}
                                </span>
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {/* Team QA batch 6 (QF-1): a permanently deleted customer keeps their schedule
                                (delete-customer keeps the ledger), but has no account to record against. */}
                            {clients.length > 0 && !clients.some((client) => client.id === schedule.customerId) ? (
                              <>
                                <p className="basis-full text-xs text-destructive">
                                  This customer&apos;s account no longer exists, so payments cannot be recorded here.
                                </p>
                                {/* Its own sheet is gone with the account, so Unlink is offered here: otherwise the
                                    schedule holds the house forever. */}
                                <ConfirmDestructive
                                  title={`Unlink ${schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId)}?`}
                                  description="This cancels the deleted customer's payment schedule and frees the house (Available, or Reserved while another customer still holds it). Payments already recorded stay in the ledger as history."
                                  confirmLabel="Unlink"
                                  trigger={
                                    <Button variant="outline" className="text-destructive" disabled={changingScheduleId === schedule.id}>
                                      {changingScheduleId === schedule.id ? 'Saving…' : 'Unlink'}
                                    </Button>
                                  }
                                  onConfirm={() => void submitScheduleChange('schedule_cancellation', schedule)}
                                />
                              </>
                            ) : null}
                            <Button
                              variant="outline"
                              disabled={clients.length > 0 && !clients.some((client) => client.id === schedule.customerId)}
                              onClick={() => {
                                setActiveClientId(schedule.customerId);
                                openQuickAction('transaction', schedule.customerId);
                                // The schedule's own house, so the payment lands against it.
                                setTransactionForm((prev) => ({ ...prev, propertyId: schedule.propertyId || 'none' }));
                              }}
                            >
                              Record Payment
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => recalculateSchedule(schedule)}
                              disabled={recalculatingScheduleId === schedule.id}
                            >
                              {recalculatingScheduleId === schedule.id ? 'Recalculating...' : 'Recalculate'}
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() =>
                                setProgressTarget({
                                  customerId: schedule.customerId,
                                  customerName: schedule.customerName ?? getClientDisplayName(schedule.customerId),
                                  propertyId: schedule.propertyId,
                                  propertyName: schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId),
                                })
                              }
                            >
                              Update progress
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                    <Pager view={pageOf(filteredPaymentSchedules, schedulesPage, SCHEDULE_PAGE_SIZE)} onPage={setSchedulesPage} />
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="actions">
            <div className="grid gap-6 xl:grid-cols-12">
              <Card className="xl:col-span-4">
                <CardHeader>
                  <CardTitle className={SECTION_HEADER_TITLE_CLASS}>Quick Actions</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Only one form stays open at a time so the workspace remains focused.
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  {CLIENT_QUICK_ACTIONS.map((action) => (
                    <button
                      key={action.value}
                      type="button"
                      className={`w-full rounded-surface border p-4 text-left transition ${
                        activeQuickAction === action.value
                          ? 'border-primary bg-primary/5 shadow-sm'
                          : 'hover:border-primary/40 hover:bg-muted/40'
                      }`}
                      onClick={() => openQuickAction(action.value, activeClientId || undefined)}
                    >
                      <p className="font-semibold">{action.title}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{action.description}</p>
                    </button>
                  ))}

                  <div className="rounded-surface border bg-muted/20 p-4">
                    <p className="text-sm font-semibold">Active customer context</p>
                    {activeClient ? (
                      <div className="mt-3 space-y-2 text-sm">
                        <p className="font-medium">{activeClient.name}</p>
                        <p className="text-muted-foreground">
                          {activeClient.email || 'No email'} / {activeClient.phone || 'No phone'}
                        </p>
                        <div className="grid grid-cols-2 gap-2 pt-2 text-xs text-muted-foreground">
                          <div className="rounded-control border bg-background p-3">
                            Available
                            <p className="mt-1 text-sm font-semibold text-foreground">
                              {formatPeso(
                                activeClientBalance?.availableBalance ??
                                  activeClient.available ??
                                  activeClient.balance
                              )}
                            </p>
                          </div>
                          <div className="rounded-control border bg-background p-3">
                            Monthly Due
                            <p className="mt-1 text-sm font-semibold text-foreground">
                              {formatPeso(activeClientBalance?.monthlyDue ?? 0)}
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-muted-foreground">
                        Select a customer from Customer Records to prefill transaction or schedule forms.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="xl:col-span-8">
                <CardHeader className="border-b bg-muted/20">
                  <CardTitle className={SECTION_HEADER_TITLE_CLASS}>
                    {CLIENT_QUICK_ACTIONS.find((action) => action.value === activeQuickAction)?.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-6">
                  {activeQuickAction === 'transaction' ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label id="customer-label">Customer *</Label>
                          <Popover open={txClientOpen} onOpenChange={setTxClientOpen}>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                role="combobox"
                                aria-labelledby="customer-label"
                                className={`w-full justify-between font-normal ${txErrors.clientId ? 'border-red-500' : ''}`}
                              >
                                {transactionForm.clientId
                                  ? (clients.find(c => c.id === transactionForm.clientId)?.name ?? 'Search customer...')
                                  : 'Search customer...'}
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                              <Command>
                                <CommandInput placeholder="Search by name or email..." />
                                <CommandEmpty>No customer found.</CommandEmpty>
                                <CommandList>
                                  <CommandGroup>
                                    {clients.map((client) => (
                                      <CommandItem
                                        key={client.id}
                                        value={`${client.name} ${client.email}`}
                                        onSelect={() => {
                                          setActiveClientId(client.id);
                                          setTransactionForm(prev => ({ ...prev, clientId: client.id }));
                                          setTxErrors(prev => ({ ...prev, clientId: '' }));
                                          setTxClientOpen(false);
                                        }}
                                      >
                                        <Check className={`mr-2 h-4 w-4 ${client.id === transactionForm.clientId ? 'opacity-100' : 'opacity-0'}`} />
                                        <div>
                                          <p className="text-sm font-medium">{client.name}</p>
                                          <p className="text-xs text-muted-foreground">{client.email}</p>
                                        </div>
                                      </CommandItem>
                                    ))}
                                  </CommandGroup>
                                </CommandList>
                              </Command>
                            </PopoverContent>
                          </Popover>
                          {txErrors.clientId && <p className="mt-1 text-xs text-destructive">{txErrors.clientId}</p>}
                        </div>
                        <div>
                          <Label id="property-label">Property</Label>
                          <Select value={transactionForm.propertyId} onValueChange={(v) => setTransactionForm(prev => ({ ...prev, propertyId: v }))}>
                            <SelectTrigger aria-labelledby="property-label" className="w-full">
                              <SelectValue placeholder="No linked property" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">No linked property</SelectItem>
                              {/* Team QA 2026-10-27 (batch 5, QE-3): not a house another customer holds,
                                  nor one marked Reserved or Sold that this customer does not hold;
                                  /api/approve-pending refuses both for a reservation or payment. */}
                              {properties
                                .filter((property) => isOfferableTo(property, transactionForm.clientId || null, paymentSchedules, financialTransactions) || property.id === transactionForm.propertyId)
                                .map((property) => (
                                <SelectItem key={property.id} value={property.id}>
                                  {property.name} - {property.location}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label id="transaction-type-label">Transaction Type *</Label>
                          <Select value={transactionForm.type} onValueChange={(v) => setTransactionForm(prev => ({ ...prev, type: v as FinancialTransactionType }))}>
                            <SelectTrigger aria-labelledby="transaction-type-label" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="payment">Payment</SelectItem>
                              <SelectItem value="reservation">Reservation</SelectItem>
                              <SelectItem value="refund">Refund</SelectItem>
                              <SelectItem value="adjustment">Adjustment</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label id="payment-method-label">Payment Method</Label>
                          <Select value={transactionForm.paymentMethod} onValueChange={(v) => setTransactionForm(prev => ({ ...prev, paymentMethod: v as FinancialPaymentMethod }))}>
                            <SelectTrigger aria-labelledby="payment-method-label" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="cash">Cash</SelectItem>
                              <SelectItem value="bank-transfer">Bank Transfer</SelectItem>
                              <SelectItem value="check">Check</SelectItem>
                              <SelectItem value="online">Online</SelectItem>
                              <SelectItem value="not-specified">Not specified</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="tx-amount">Amount *</Label>
                          <Input
                            id="tx-amount"
                            type="number"
                            value={transactionForm.amount}
                            onChange={(e) => {
                              setTransactionForm((prev) => ({ ...prev, amount: e.target.value }));
                              if (txErrors.amount) setTxErrors(prev => ({ ...prev, amount: '' }));
                            }}
                            placeholder="50000"
                            className={`${FIELD_CLASS} ${txErrors.amount ? 'border-red-500' : ''}`}
                          />
                          {transactionForm.amount && !txErrors.amount && transactionAmountProblem(transactionForm.type, Number(transactionForm.amount)) && (
                            <p className="mt-1 text-xs text-destructive">{transactionAmountProblem(transactionForm.type, Number(transactionForm.amount))}</p>
                          )}
                          {txErrors.amount && <p className="mt-1 text-xs text-destructive">{txErrors.amount}</p>}
                        </div>
                        <div>
                          <Label htmlFor="tx-date">Recorded Date</Label>
                          <Input
                            id="tx-date"
                            type="date"
                            value={transactionForm.recordedDate}
                            onChange={(e) =>
                              setTransactionForm((prev) => ({ ...prev, recordedDate: e.target.value }))
                            }
                            className={FIELD_CLASS}
                          />
                        </div>
                      </div>

                      <div>
                        <Label htmlFor="tx-description">Description *</Label>
                        <Input
                          id="tx-description"
                          maxLength={TRANSACTION_DESCRIPTION_MAX}
                          value={transactionForm.description}
                          onChange={(e) => {
                            setTransactionForm((prev) => ({ ...prev, description: e.target.value }));
                            if (txErrors.description) setTxErrors(prev => ({ ...prev, description: '' }));
                          }}
                          placeholder="Monthly payment for Garden Villas"
                          className={`${FIELD_CLASS} ${txErrors.description ? 'border-red-500' : ''}`}
                        />
                        {txErrors.description && <p className="mt-1 text-xs text-destructive">{txErrors.description}</p>}
                      </div>

                      <div>
                        <Label htmlFor="tx-reference">Reference Number</Label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Input
                            id="tx-reference"
                            value={transactionForm.referenceNumber}
                            onChange={(e) =>
                              setTransactionForm((prev) => ({ ...prev, referenceNumber: e.target.value }))
                            }
                            className={FIELD_CLASS}
                          />
                          <Button
                            variant="outline"
                            onClick={() =>
                              setTransactionForm((prev) => ({
                                ...prev,
                                referenceNumber: generateTransactionReferenceNumber(),
                              }))
                            }
                          >
                            Regenerate
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2">
                        <Button onClick={recordTransaction} disabled={isRecordingTransaction}>
                          <Plus className="mr-2 h-4 w-4" />
                          {isRecordingTransaction ? 'Recording...' : 'Record Transaction'}
                        </Button>
                        <Button variant="outline" onClick={() => resetTransactionForm(activeClientId)}>
                          Clear
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {activeQuickAction === 'schedule' ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label id="customer-2-label">Customer *</Label>
                          <Popover open={schedClientOpen} onOpenChange={setSchedClientOpen}>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                role="combobox"
                                aria-labelledby="customer-2-label"
                                className={`w-full justify-between font-normal ${schedErrors.clientId ? 'border-red-500' : ''}`}
                              >
                                {scheduleForm.clientId
                                  ? (clients.find(c => c.id === scheduleForm.clientId)?.name ?? 'Search customer...')
                                  : 'Search customer...'}
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                              <Command>
                                <CommandInput placeholder="Search by name or email..." />
                                <CommandEmpty>No customer found.</CommandEmpty>
                                <CommandList>
                                  <CommandGroup>
                                    {clients.map((client) => (
                                      <CommandItem
                                        key={client.id}
                                        value={`${client.name} ${client.email}`}
                                        onSelect={() => {
                                          setActiveClientId(client.id);
                                          setScheduleForm(prev => ({ ...prev, clientId: client.id }));
                                          setSchedErrors(prev => ({ ...prev, clientId: '' }));
                                          setSchedClientOpen(false);
                                        }}
                                      >
                                        <Check className={`mr-2 h-4 w-4 ${client.id === scheduleForm.clientId ? 'opacity-100' : 'opacity-0'}`} />
                                        <div>
                                          <p className="text-sm font-medium">{client.name}</p>
                                          <p className="text-xs text-muted-foreground">{client.email}</p>
                                        </div>
                                      </CommandItem>
                                    ))}
                                  </CommandGroup>
                                </CommandList>
                              </Command>
                            </PopoverContent>
                          </Popover>
                          {schedErrors.clientId && <p className="mt-1 text-xs text-destructive">{schedErrors.clientId}</p>}
                        </div>
                        <div>
                          <Label id="property-2-label">Property *</Label>
                          <Select value={scheduleForm.propertyId} onValueChange={(v) => { setScheduleForm(prev => ({ ...prev, propertyId: v })); setSchedErrors(prev => ({ ...prev, propertyId: '' })); }}>
                            <SelectTrigger aria-labelledby="property-2-label" className={`w-full ${schedErrors.propertyId ? 'border-red-500' : ''}`}>
                              <SelectValue placeholder="Choose property" />
                            </SelectTrigger>
                            <SelectContent>
                              {/* Team QA 2026-10-25: a house another customer already holds is not offered;
                                  /api/approve-pending refuses it as well. Since 2026-10-27 (QC-11) "holds"
                                  includes a reservation or payment, not only a schedule. */}
                              {properties
                                .filter((property) => !paymentSchedules.some((schedule) => schedule.propertyId === property.id))
                                .filter((property) => !findListingHolder(property.id, scheduleForm.clientId || null, paymentSchedules, financialTransactions))
                                .map((property) => (
                                <SelectItem key={property.id} value={property.id}>
                                  {property.name} - {formatPeso(property.price)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {schedErrors.propertyId && <p className="mt-1 text-xs text-destructive">{schedErrors.propertyId}</p>}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="schedule-down-payment">Down Payment (PHP)</Label>
                          <Input
                            id="schedule-down-payment"
                            inputMode="decimal"
                            value={scheduleForm.downPaymentAmount}
                            onChange={(e) => {
                              setScheduleForm((prev) => ({ ...prev, downPaymentAmount: e.target.value }));
                              setSchedErrors((prev) => ({ ...prev, downPayment: '' }));
                            }}
                            className={`${FIELD_CLASS} ${schedErrors.downPayment ? 'border-red-500' : ''}`}
                          />
                          <p className="mt-1 text-xs text-muted-foreground">
                            {!scheduleProperty
                              ? 'Choose a property first.'
                              : scheduleDownPct === null
                                ? <>Left to pay: <span className="figure">{formatPeso(scheduleRemaining)}</span></>
                                : <><span className="figure">{scheduleDownPct}%</span> of <span className="figure">{formatPeso(scheduleRemaining)}</span> left to pay</>}
                          </p>
                          {scheduleProperty && scheduleForm.downPaymentAmount.trim() !== '' && scheduleDownPct === null && !schedErrors.downPayment && (
                            <p className="mt-1 text-xs text-destructive">The down payment cannot be more than what is left to pay.</p>
                          )}
                          {schedErrors.downPayment && <p className="mt-1 text-xs text-destructive">{schedErrors.downPayment}</p>}
                        </div>
                        <div>
                          <Label htmlFor="schedule-interest">Interest Rate %</Label>
                          <Input
                            id="schedule-interest"
                            type="number"
                            value={scheduleForm.interestRate}
                            onChange={(e) =>
                              setScheduleForm((prev) => ({ ...prev, interestRate: e.target.value }))
                            }
                            className={FIELD_CLASS}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="schedule-term">Term (months)</Label>
                          <Input
                            id="schedule-term"
                            type="number"
                            value={scheduleForm.termMonths}
                            onChange={(e) =>
                              setScheduleForm((prev) => ({ ...prev, termMonths: e.target.value }))
                            }
                            className={FIELD_CLASS}
                          />
                        </div>
                        <div>
                          <Label htmlFor="schedule-start-date">Start Date</Label>
                          <Input
                            id="schedule-start-date"
                            type="date"
                            value={scheduleForm.startDate}
                            onChange={(e) =>
                              setScheduleForm((prev) => ({ ...prev, startDate: e.target.value }))
                            }
                            className={FIELD_CLASS}
                          />
                        </div>
                      </div>

                      {/* Team QA 2026-10-27 (QC-9): the monthly total while filing. */}
                      <PaymentPlanPreview
                        base={scheduleRemaining}
                        baseLabel="Left to pay"
                        downPayment={scheduleForm.downPaymentAmount.trim() === '' ? Number.NaN : Number(scheduleForm.downPaymentAmount)}
                        interestRate={Number(scheduleForm.interestRate)}
                        termMonths={Number(scheduleForm.termMonths)}
                      />

                      <div className="flex flex-wrap gap-2 pt-2">
                        <Button onClick={createClientSchedule} disabled={isCreatingSchedule}>
                          <Plus className="mr-2 h-4 w-4" />
                          {isCreatingSchedule ? 'Creating...' : 'Create Schedule'}
                        </Button>
                        <Button variant="outline" onClick={() => resetScheduleForm(activeClientId)}>
                          Clear
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {activeQuickAction === 'quotation' ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label id="customer-3-label">Customer *</Label>
                          <Popover open={quotClientOpen} onOpenChange={setQuotClientOpen}>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                role="combobox"
                                aria-labelledby="customer-3-label"
                                className={`w-full justify-between font-normal ${quotErrors.clientId ? 'border-red-500' : ''}`}
                              >
                                {quotationForm.clientId
                                  ? (clients.find(c => c.id === quotationForm.clientId)?.name ?? 'Search customer...')
                                  : 'Search customer...'}
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                              <Command>
                                <CommandInput placeholder="Search by name or email..." />
                                <CommandEmpty>No customer found.</CommandEmpty>
                                <CommandList>
                                  <CommandGroup>
                                    {clients.map((client) => (
                                      <CommandItem
                                        key={client.id}
                                        value={`${client.name} ${client.email}`}
                                        onSelect={() => {
                                          setActiveClientId(client.id);
                                          setQuotationForm(prev => ({ ...prev, clientId: client.id }));
                                          setQuotErrors(prev => ({ ...prev, clientId: '' }));
                                          setQuotClientOpen(false);
                                        }}
                                      >
                                        <Check className={`mr-2 h-4 w-4 ${client.id === quotationForm.clientId ? 'opacity-100' : 'opacity-0'}`} />
                                        <div>
                                          <p className="text-sm font-medium">{client.name}</p>
                                          <p className="text-xs text-muted-foreground">{client.email}</p>
                                        </div>
                                      </CommandItem>
                                    ))}
                                  </CommandGroup>
                                </CommandList>
                              </Command>
                            </PopoverContent>
                          </Popover>
                          {quotErrors.clientId && <p className="mt-1 text-xs text-destructive">{quotErrors.clientId}</p>}
                        </div>
                        <div>
                          <Label id="property-3-label">Property *</Label>
                          <Select value={quotationForm.propertyId} onValueChange={(v) => { setQuotationForm(prev => ({ ...prev, propertyId: v })); setQuotErrors(prev => ({ ...prev, propertyId: '' })); }}>
                            <SelectTrigger aria-labelledby="property-3-label" className={`w-full ${quotErrors.propertyId ? 'border-red-500' : ''}`}>
                              <SelectValue placeholder="Choose property" />
                            </SelectTrigger>
                            <SelectContent>
                              {/* Team QA 2026-10-27 (QC-11): one buyer per house; the customer could not accept a
                                  quotation on a house someone else holds (/api/respond-quotation answers 409). */}
                              {properties
                                .filter((property) => !findListingHolder(property.id, quotationForm.clientId || null, paymentSchedules, financialTransactions))
                                .map((property) => (
                                <SelectItem key={property.id} value={property.id}>
                                  {property.name} - {formatPeso(property.price)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {quotErrors.propertyId && <p className="mt-1 text-xs text-destructive">{quotErrors.propertyId}</p>}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          {/* Team QA 2026-10-27 (QC-15): typed as an amount, like Create Payment Schedule (QB-3). */}
                          <Label htmlFor="quotation-down-payment">Down Payment (PHP)</Label>
                          <Input
                            id="quotation-down-payment"
                            inputMode="decimal"
                            value={quotationForm.downPaymentAmount}
                            onChange={(e) => {
                              setQuotationForm((prev) => ({ ...prev, downPaymentAmount: e.target.value }));
                              setQuotErrors((prev) => ({ ...prev, downPayment: '' }));
                            }}
                            className={`${FIELD_CLASS} ${quotErrors.downPayment ? 'border-red-500' : ''}`}
                          />
                          <p className="mt-1 text-xs text-muted-foreground">
                            {!quotationProperty
                              ? 'Choose a property first.'
                              : quotationDownPct === null
                                ? <>Price: <span className="figure">{formatPeso(quotationProperty.price)}</span></>
                                : <><span className="figure">{quotationDownPct}%</span> of the <span className="figure">{formatPeso(quotationProperty.price)}</span> price</>}
                          </p>
                          {quotationProperty && quotationForm.downPaymentAmount.trim() !== '' && quotationDownPct === null && !quotErrors.downPayment && (
                            <p className="mt-1 text-xs text-destructive">The down payment cannot be more than the price.</p>
                          )}
                          {quotErrors.downPayment && <p className="mt-1 text-xs text-destructive">{quotErrors.downPayment}</p>}
                        </div>
                        <div>
                          <Label htmlFor="quotation-interest">Interest Rate %</Label>
                          <Input
                            id="quotation-interest"
                            type="number"
                            value={quotationForm.interestRate}
                            onChange={(e) =>
                              setQuotationForm((prev) => ({ ...prev, interestRate: e.target.value }))
                            }
                            className={FIELD_CLASS}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="quotation-term">Term (months)</Label>
                          <Input
                            id="quotation-term"
                            type="number"
                            value={quotationForm.termMonths}
                            onChange={(e) =>
                              setQuotationForm((prev) => ({ ...prev, termMonths: e.target.value }))
                            }
                            className={FIELD_CLASS}
                          />
                        </div>
                        <div>
                          <Label htmlFor="quotation-notes">Notes (optional)</Label>
                          <Input
                            id="quotation-notes"
                            type="text"
                            value={quotationForm.notes}
                            onChange={(e) =>
                              setQuotationForm((prev) => ({ ...prev, notes: e.target.value }))
                            }
                            className={FIELD_CLASS}
                          />
                        </div>
                      </div>

                      {/* Team QA 2026-10-27 (QC-15): the monthly total the customer will be quoted. */}
                      <PaymentPlanPreview
                        base={quotationProperty?.price ?? 0}
                        baseLabel="Property price"
                        downPayment={quotationForm.downPaymentAmount.trim() === '' ? Number.NaN : Number(quotationForm.downPaymentAmount)}
                        interestRate={Number(quotationForm.interestRate)}
                        termMonths={Number(quotationForm.termMonths)}
                      />

                      <div className="flex flex-wrap gap-2 pt-2">
                        <Button onClick={createQuotationFromForm} disabled={isCreatingQuotation}>
                          <Plus className="mr-2 h-4 w-4" />
                          {isCreatingQuotation ? 'Sending...' : 'Send Quotation'}
                        </Button>
                        <Button variant="outline" onClick={() => resetQuotationForm(activeClientId)}>
                          Clear
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {activeQuickAction === 'client' ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="name">Full Name *</Label>
                          <Input
                            id="name"
                            value={newClientData.name}
                            onChange={(e) => { setNewClientData((prev) => ({ ...prev, name: typePersonName(e.target.value) })); if (clientErrors.name) setClientErrors(prev => ({ ...prev, name: '' })); }}
                            placeholder="Maria Santos"
                            maxLength={ACCOUNT_TEXT_MAX_LENGTH}
                            className={`${FIELD_CLASS} ${clientErrors.name ? 'border-red-500' : ''}`}
                          />
                          {clientErrors.name && <p className="mt-1 text-xs text-destructive">{clientErrors.name}</p>}
                        </div>
                        <div>
                          <Label htmlFor="email">Email Address *</Label>
                          <Input
                            id="email"
                            type="email"
                            value={newClientData.email}
                            onChange={(e) => { setNewClientData((prev) => ({ ...prev, email: e.target.value })); if (clientErrors.email) setClientErrors(prev => ({ ...prev, email: '' })); }}
                            placeholder="maria.santos@example.com"
                            maxLength={ACCOUNT_TEXT_MAX_LENGTH}
                            className={`${FIELD_CLASS} ${clientErrors.email ? 'border-red-500' : ''}`}
                          />
                          {clientErrors.email && <p className="mt-1 text-xs text-destructive">{clientErrors.email}</p>}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="phone">Phone Number</Label>
                          <Input
                            id="phone"
                            value={newClientData.phone}
                            onChange={(e) => setNewClientData((prev) => ({ ...prev, phone: typePhoneNumber(e.target.value) }))}
                            placeholder="09171234567"
                            inputMode="numeric"
                            maxLength={PHONE_DIGITS}
                            className={FIELD_CLASS}
                          />
                        </div>
                        <div>
                          <Label htmlFor="balance">Initial Balance</Label>
                          <Input
                            id="balance"
                            type="number"
                            value={newClientData.balance}
                            onChange={(e) => setNewClientData((prev) => ({ ...prev, balance: e.target.value }))}
                            placeholder="0"
                            className={FIELD_CLASS}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="contact">Contact (optional)</Label>
                          <Input
                            id="contact"
                            value={newClientData.contact}
                            onChange={(e) => setNewClientData((prev) => ({ ...prev, contact: e.target.value }))}
                            placeholder="0917 123 4567"
                            className={FIELD_CLASS}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2">
                        <Button onClick={createNewClient}>
                          <Plus className="mr-2 h-4 w-4" />
                          Create Customer
                        </Button>
                        <Button variant="outline" onClick={resetNewClientForm}>
                          Clear Form
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>

        <Sheet open={isClientDetailSheetOpen} onOpenChange={handleClientDetailSheetOpenChange}>
          <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
            {detailClient && editingClientData ? (
              <>
                <SheetHeader className="space-y-3 sm:px-6">
                  <SheetTitle>{detailClient.name}</SheetTitle>
                  <SheetDescription>
                    Edit core customer details here without expanding the full table layout.
                  </SheetDescription>
                </SheetHeader>

                <div className="mt-2 space-y-6 px-4 sm:px-6">
                  <div className="flex flex-wrap gap-3 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-[10.5rem]">
                    <div className="rounded-surface border bg-muted/20 p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Available</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">
                        {formatPeso(detailClientBalance?.availableBalance ?? detailClient.available ?? detailClient.balance)}
                      </p>
                    </div>
                    <div className="rounded-surface border bg-muted/20 p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Reserved</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">{formatPeso(detailClientBalance?.reservedAmount ?? 0)}</p>
                    </div>
                    <div className="rounded-surface border bg-muted/20 p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Total Due</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">{formatPeso(detailClientBalance?.totalDue ?? 0)}</p>
                    </div>
                    <div className="rounded-surface border bg-muted/20 p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Monthly Due</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">{formatPeso(detailClientBalance?.monthlyDue ?? 0)}</p>
                    </div>
                    <div className="rounded-surface border bg-muted/20 p-4">
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Next Due</p>
                      <p className="figure mt-2 whitespace-nowrap text-base font-semibold">
                        <span className="figure">{formatDate(detailClientBalance?.nextPaymentDate ?? null)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="detail-client-name">Full Name</Label>
                        <Input
                          id="detail-client-name"
                          value={editingClientData.name}
                          onChange={(e) =>
                            setEditingClientData((prev) => (prev ? { ...prev, name: typePersonName(e.target.value) } : prev))
                          }
                          className={FIELD_CLASS}
                        />
                      </div>
                      <div>
                        <Label htmlFor="detail-client-email">Email Address</Label>
                        <Input
                          id="detail-client-email"
                          type="email"
                          value={editingClientData.email}
                          onChange={(e) =>
                            setEditingClientData((prev) => (prev ? { ...prev, email: e.target.value } : prev))
                          }
                          className={FIELD_CLASS}
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="detail-client-phone">Phone Number</Label>
                        <Input
                          id="detail-client-phone"
                          value={editingClientData.phone}
                          onChange={(e) =>
                            setEditingClientData((prev) => (prev ? { ...prev, phone: typePhoneNumber(e.target.value) } : prev))
                          }
                          inputMode="numeric"
                          maxLength={PHONE_DIGITS}
                          className={FIELD_CLASS}
                        />
                      </div>
                      <div>
                        <Label htmlFor="detail-client-contact">Alternate Contact</Label>
                        <Input
                          id="detail-client-contact"
                          value={editingClientData.contact ?? ''}
                          onChange={(e) =>
                            setEditingClientData((prev) => (prev ? { ...prev, contact: e.target.value } : prev))
                          }
                          className={FIELD_CLASS}
                        />
                      </div>
                    </div>

                    {/* Read-only: see saveClientEdits. These were editable number fields. */}
                    <dl className="grid gap-4 border-t pt-4 sm:grid-cols-3">
                      <div>
                        <dt className="text-sm text-muted-foreground">Available</dt>
                        <dd className="figure">
                          {formatPeso(detailClientBalance?.availableBalance ?? detailClient.available ?? detailClient.balance)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-sm text-muted-foreground">Credits</dt>
                        <dd className="figure">{formatPeso(detailClient.credits ?? 0)}</dd>
                      </div>
                      <div>
                        <dt className="text-sm text-muted-foreground">Debits</dt>
                        <dd className="figure">{formatPeso(detailClient.debits ?? 0)}</dd>
                      </div>
                    </dl>
                    <p className="text-xs text-muted-foreground">
                      Balances come from recorded transactions. To change one, record a transaction.
                    </p>
                  </div>

                  <div className="rounded-surface border bg-muted/20 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold">Linked schedules</p>
                        <p className="text-sm text-muted-foreground">
                          {detailClientSchedules.length} schedule(s) currently tied to this client.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() => openQuickAction('transaction', detailClient.id)}
                        >
                          Record Transaction
                        </Button>
                        <Button onClick={() => openQuickAction('schedule', detailClient.id)}>
                          Create Schedule
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                <SheetFooter className="mt-8 border-t border-border sm:justify-between sm:px-6">
                  <Button
                    variant="outline"
                    onClick={() => toggleArchiveClient(detailClient.id, detailClient.archived ?? false)}
                  >
                    {detailClient.archived ? 'Restore Account' : 'Archive Account'}
                  </Button>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={closeClientDetailSheet}>
                      Cancel
                    </Button>
                    <Button onClick={saveClientEdits} disabled={isSavingClientDetails}>
                      <Save className="mr-2 h-4 w-4" />
                      {isSavingClientDetails ? 'Saving...' : 'Save Changes'}
                    </Button>
                  </div>
                </SheetFooter>
              </>
            ) : (
              <>
                <SheetHeader>
                  <SheetTitle>Customer Details</SheetTitle>
                  <SheetDescription>No customer selected.</SheetDescription>
                </SheetHeader>
              </>
            )}
          </SheetContent>
        </Sheet>

        {/* Rendered here because the Recalculate button lives on this page (B98): mounted on the
            dashboard's return instead, it never opened. */}
        <Dialog open={recalcDialogOpen} onOpenChange={setRecalcDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Recalculate Payment Schedule</DialogTitle>
              <DialogDescription>
                Adjust the interest rate, term, or start date. The schedule is regenerated from the same
                price, and payments already made stay credited to it.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="recalc-rate">Annual Interest Rate (%)</Label>
                <Input
                  id="recalc-rate"
                  type="number"
                  min="0"
                  step="0.1"
                  value={recalcForm.interestRate}
                  onChange={(e) => setRecalcForm((prev) => ({ ...prev, interestRate: e.target.value }))}
                  className={FIELD_CLASS}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="recalc-term">Term (months)</Label>
                <Input
                  id="recalc-term"
                  type="number"
                  min="1"
                  step="1"
                  value={recalcForm.termMonths}
                  onChange={(e) => setRecalcForm((prev) => ({ ...prev, termMonths: e.target.value }))}
                  className={FIELD_CLASS}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="recalc-start">Start Date</Label>
                <Input
                  id="recalc-start"
                  type="date"
                  value={recalcForm.startDate}
                  onChange={(e) => setRecalcForm((prev) => ({ ...prev, startDate: e.target.value }))}
                  className={FIELD_CLASS}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRecalcDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => { void handleRecalcSubmit(); }}>
                Recalculate
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  if (currentPage === 'inquiries') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Accountant"
          title="Financial Inquiries"
          description="Customer questions routed to the accounts desk; resolved ones move to the history below."
        />

        {selectedInquiry && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Respond to Inquiry</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <ContactOriginNote message={selectedInquiry.message} email={selectedInquiry.clientEmail} />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h4 className="font-semibold mb-2">Customer Information</h4>
                  <p><strong>Name:</strong> {selectedInquiry.clientName}</p>
                  <p><strong>Email:</strong> {selectedInquiry.clientEmail}</p>
                  <p><strong>Property:</strong> {selectedInquiry.propertyName}</p>
                </div>
                <div>
                  <h4 className="font-semibold mb-2">Original Message</h4>
                  <p className="text-muted-foreground">{selectedInquiry.message}</p>
                </div>
              </div>
              <ReplyThread kind="inquiries" record={selectedInquiry} viewer="staff" replyBox={false} legacyResponse={selectedInquiry.response} />
              {staffMustWait ? <p className="text-sm text-muted-foreground">Waiting for the customer to reply. You can respond again after that.</p> : null}
              <div>
                <label className="block text-sm font-medium mb-2">Your Response</label>
                <Textarea
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder="Your updated balance and payment options are listed below."
                  rows={4}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button disabled={staffMustWait || !responseText.trim()} onClick={async () => {
                  if (!selectedInquiry || !responseText.trim()) return;
                  const outcome = await sendInquiryResponse(selectedInquiry, responseText.trim(), REPLY_KEEPS_OPEN);
                  const feedback = inquiryResponseFeedback(outcome, 'respond');
                  toast[feedback.level](feedback.message);
                  // Keep the dialog open and the typed text intact on failure, so the staff
                  // member's words are not silently thrown away by a rejected write.
                  if (outcome === 'failed') return;
                  setInquiries((prev) =>
                    prev.map((inq) =>
                      inq.id === selectedInquiry.id
                        ? { ...inq, response: responseText, status: REPLY_KEEPS_OPEN }
                        : inq
                    )
                  );
                  setSelectedInquiry(null);
                  setResponseText('');
                }}>
                  Send Response
                </Button>
                <Button variant="outline" onClick={() => setSelectedInquiry(null)}>
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {liveInquiries.length === 0 ? (
          <DashboardEmptyState
            title="No open financial inquiries"
            description="Questions routed to the accountant team will show up here."
            icon={MessageSquare}
          />
        ) : (
          <div className="space-y-4">
            {liveInquiries.map((inquiry) => (
              <Card key={inquiry.id}>
                <CardContent className="p-6">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold">{inquiry.clientName}</h2>
                        <DomainStatus domain="inquiry" status={inquiry.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                        <UserIcon className="h-4 w-4 mr-1" />
                        <span>{inquiry.clientEmail}</span>
                        <MessageSquare className="h-4 w-4 ml-4 mr-1" />
                        <span>{inquiry.propertyName}</span>
                      </div>
                      <p className="text-muted-foreground">{inquiry.message}</p>
                    <RecordDates record={inquiry} />
                      {inquiry.createdAt ? null : <p className="text-xs text-muted-foreground">Received: <span className="figure">{formatDate(inquiry.date)}</span></p>}
                      {inquiry.response ? (
                        <p className="text-xs text-muted-foreground">Response: {inquiry.response}</p>
                      ) : null}
                    </div>
                    {/* Two defects lived here. (1) The row rendered unconditionally, so an
                        inquiry already marked Resolved still offered "Mark Resolved" -- pressing
                        it re-sends a response and re-notifies the customer about something that
                        is already closed. (2) `flex-wrap` with no `shrink-0`: a long response
                        line widened the left column, squeezed this row below its two-button
                        width and wrapped it into a vertical stack, so identical cards had
                        different action layouts depending on how much the customer had typed. */}
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => setSelectedInquiry(inquiry)}
                      >
                        {inquiry.status === 'Resolved' ? 'Add Response' : 'Respond'}
                      </Button>
                      {inquiry.status !== 'Resolved' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const outcome = await sendInquiryResponse(inquiry, inquiry.response ?? 'Marked resolved');
                          const feedback = inquiryResponseFeedback(outcome, 'resolve');
                          toast[feedback.level](feedback.message);
                          if (outcome === 'failed') return;
                          setInquiries((prev) =>
                            prev.map((inq) =>
                              inq.id === inquiry.id ? { ...inq, status: 'Resolved', response: inq.response } : inq
                            )
                          );
                        }}
                      >
                        Mark Resolved
                      </Button>
                      )}
                      <TransferMenu kind="inquiry" record={inquiry} onMoved={() => setInquiries((prev) => prev.filter((i) => i.id !== inquiry.id))} />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <HistoryPanel
          title="Resolved inquiries"
          description="Answered and closed. Removing one clears it from this list only -- the customer keeps their copy."
          items={historyInquiries}
          getKey={(i) => i.id}
          getStatus={(i) => i.status}
          getSearchText={(i) =>
            [i.clientName, i.clientEmail, i.propertyName, i.message, i.response].filter(Boolean).join(" ")
          }
          emptyIcon={MessageSquare}
          emptyTitle="No resolved inquiries yet."
          emptyHint="An inquiry moves here once it is marked Resolved."
          onRemove={(i) => {
            dismissInquiryForStaff(i.id).catch((error) => {
              console.error("Failed to remove inquiry from history", error);
              toast.error("Could not remove that inquiry. Please try again.");
            });
          }}
          renderItem={(i) => (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{i.clientName}</span>
                <DomainStatus domain="inquiry" status={i.status} />
              </div>
              <p className="text-sm text-muted-foreground">{i.clientEmail}</p>
              <p className="text-sm">{i.message}</p>
              {i.response ? (
                <p className="text-xs text-muted-foreground">Response: {i.response}</p>
              ) : null}
              {i.createdAt ? null : <p className="text-xs text-muted-foreground">Received: <span className="figure">{formatDate(i.date)}</span></p>}
            </div>
          )}
        />
      </div>
    );
  }

  if (currentPage === 'documents') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Accountant"
          title="Document Requests"
          description="Customer requests for copies of contracts and financial documents."
        />
        {focusedRequest ? (
          <Card className="mb-4 ring-2 ring-[var(--annotation)]" data-testid="focused-document-request">
            <CardContent className="p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">From your notification</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{focusedRequest.documentType}</h2>
                    <DomainStatus domain="request" status={focusedRequest.status} />
                  </div>
                  <p className="text-muted-foreground">
                    {focusedRequest.customerName || focusedRequest.customerEmail || focusedRequest.customerId}
                  </p>
                  {focusedRequest.notes ? <p className="text-muted-foreground">{focusedRequest.notes}</p> : null}
                  {focusedRequest.status === 'cancelled' ? (
                    <p className="text-sm">
                      The customer cancelled this request
                      {focusedRequest.cancelledAt ? (
                        <> on <span className="figure">{focusedRequest.cancelledAt.toLocaleString()}</span></>
                      ) : null}
                      . Nothing more is needed.
                    </p>
                  ) : null}
                </div>
                <Button size="sm" variant="outline" onClick={() => setFocusedRequestId(null)}>
                  Dismiss
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}
        {documentRequests.length === 0 ? (
          <DashboardEmptyState
            title="No document requests yet"
            description="Customers can request photocopies of contracts and financial documents from their My Documents page."
            icon={MessageSquare}
          />
        ) : (
          <div className="space-y-4">
            {liveDocumentRequests.length === 0 ? (
              <EmptyState icon={MessageSquare} title="No pending document requests" hint="Delivered and rejected requests are in the history below." />
            ) : null}
            {liveDocumentRequests.map((req) => (
              <Card key={req.id}>
                <CardContent className="p-6">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold">{req.documentType}</h2>
                        <DomainStatus domain="request" status={req.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                        <UserIcon className="h-4 w-4 mr-1" />
                        <span>{req.customerName || req.customerEmail || req.customerId}</span>
                      </div>
                      {req.notes ? <p className="text-muted-foreground">{req.notes}</p> : null}
                    <RecordDates record={req} />
                      {req.staffNote ? (
                        <p className="text-xs text-muted-foreground">Your note: {req.staffNote}</p>
                      ) : null}
                      <DocumentRequestNoteHistory requestId={req.id} />
                    </div>
                    {req.status === 'requested' || req.status === 'approved' ? (
                      <div className="w-full max-w-sm space-y-2">
                        <Textarea
                          value={docRequestStaffNotes[req.id] ?? ''}
                          onChange={(e) =>
                            setDocRequestStaffNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Optional note for the customer"
                          rows={2}
                        />
                        <div className="flex flex-wrap gap-2">
                          {req.status === 'requested' ? (
                            <>
                              <Button
                                size="sm"
                                disabled={isPending(req.id)}
                                onClick={() => {
                                  void guard(req.id, {
                                    write: () =>
                                      respondToDocumentRequest(req.id, 'approved', {
                                        staffNote: docRequestStaffNotes[req.id],
                                        respondedBy: currentUser.id,
                                        respondedByName: currentUser.name,
                                        notifyUid: req.customerId,
                                        documentType: req.documentType,
                                      }),
                                    errorMessage: 'Could not approve that document request. Please try again.',
                                  });
                                }}
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isPending(req.id)}
                                onClick={() => {
                                  void guard(req.id, {
                                    write: () =>
                                      respondToDocumentRequest(req.id, 'rejected', {
                                        staffNote: docRequestStaffNotes[req.id],
                                        respondedBy: currentUser.id,
                                        respondedByName: currentUser.name,
                                        notifyUid: req.customerId,
                                        documentType: req.documentType,
                                      }),
                                    errorMessage: 'Could not reject that document request. Please try again.',
                                  });
                                }}
                              >
                                Reject
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              disabled={isPending(req.id)}
                              onClick={() => {
                                void guard(req.id, {
                                  write: () =>
                                    respondToDocumentRequest(req.id, 'delivered', {
                                      staffNote: docRequestStaffNotes[req.id],
                                      respondedBy: currentUser.id,
                                      respondedByName: currentUser.name,
                                      notifyUid: req.customerId,
                                      documentType: req.documentType,
                                    }),
                                  errorMessage: 'Could not update that document request. Please try again.',
                                });
                              }}
                            >
                              Mark Delivered
                            </Button>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <HistoryPanel
          title="Past document requests"
          description="Delivered, rejected and cancelled requests. Removing one clears it from this list only."
          items={historyDocumentRequests}
          getKey={(d) => d.id}
          getStatus={(d) => d.status}
          getSearchText={(d) =>
            [d.customerName, d.customerEmail, d.documentType, d.notes, d.staffNote, d.respondedByName]
              .filter(Boolean)
              .join(" ")
          }
          emptyIcon={FileText}
          emptyTitle="No past document requests yet."
          emptyHint="A request moves here once it is delivered, rejected or cancelled."
          onRemove={(d) => {
            dismissDocumentRequestForStaff(d.id).catch((error) => {
              console.error("Failed to remove document request from history", error);
              toast.error("Could not remove that request. Please try again.");
            });
          }}
          renderItem={(d) => (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{d.customerName ?? d.customerEmail ?? "Customer"}</span>
                <DomainStatus domain="request" status={d.status} />
              </div>
              <p className="text-sm">{d.documentType}</p>
              {d.notes ? <p className="text-sm text-muted-foreground">{d.notes}</p> : null}
              {d.staffNote ? (
                <p className="text-xs text-muted-foreground">Staff note: {d.staffNote}</p>
              ) : null}
            </div>
          )}
        />
      </div>
    );
  }

  if (currentPage === 'properties') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Accountant"
          title="Property Management"
          description="The listings and furniture catalogue customers see; new listings are listed as soon as you save them."
          actions={
            <>
            <Button
              variant={showAddProperty ? 'outline' : 'default'}
              aria-expanded={showAddProperty}
              aria-controls="add-property-form"
              onClick={() => setShowAddProperty((open) => !open)}
            >
              <Plus className="h-4 w-4 mr-2" />
              {showAddProperty ? 'Close property form' : 'Add property'}
            </Button>
            <Button
              variant="outline"
              aria-expanded={showAddFurniture}
              aria-controls="add-furniture-form"
              onClick={() => setShowAddFurniture((open) => !open)}
            >
              <Plus className="h-4 w-4 mr-2" />
              {showAddFurniture ? 'Close furniture form' : 'Add furniture'}
            </Button>
            <Button variant="outline" onClick={() => setReportOpen(true)}>
              <FileDown className="h-4 w-4 mr-2" />
              Property report
            </Button>
            </>
          }
        />
        <PropertyReportDialog
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          rows={listingRows(properties, lots, paymentSchedules)}
          exportedBy={currentUser.name}
        />

        <PropertySummary properties={properties} />

        {/* A new listing whose second step failed waits here with Finish saving, as transactions and
            schedules do on their pages (code review 2026-10-21: it had nowhere to be finished). */}
        <SubmittedForApproval
          submissions={visibleSubmissions(mySubmissions, 'property_listing', Date.now())}
          formatDate={formatDate}
          onFinish={finishSaving}
        />

        {showAddProperty ? (
        <Card className="mb-6" id="add-property-form">
          <CardHeader>
            <CardTitle>Add Property</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="prop-name">Name *</Label>
                <Input
                  id="prop-name"
                  value={newPropertyData.name}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Skyline Residences"
                  className={FIELD_CLASS}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="prop-location">Location *</Label>
                <Input
                  id="prop-location"
                  value={newPropertyData.location}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder={MALOLOS_HEIGHTS_LOCATION}
                  className={FIELD_CLASS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label htmlFor="prop-type">Type *</Label>
                <Select
                  value={newPropertyData.type}
                  onValueChange={(v) => setNewPropertyData((prev) => ({ ...prev, type: v }))}
                >
                  <SelectTrigger className="w-full" id="prop-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROPERTY_TYPES.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                    {/* A property saved before this list existed (or by Android) keeps its own value
                        rather than being silently rewritten to the default when staff open the form. */}
                    {PROPERTY_TYPES.includes(newPropertyData.type as (typeof PROPERTY_TYPES)[number]) ? null : (
                      <SelectItem value={newPropertyData.type}>{newPropertyData.type}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
              {newPropertyData.type === 'Lot Only' ? null : (
              <div className="space-y-2">
                <Label htmlFor="prop-stories">Stories *</Label>
                <Input
                  id="prop-stories"
                  type="number"
                  min={1}
                  value={newPropertyData.stories}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, stories: e.target.value }))}
                  placeholder="3"
                  className={FIELD_CLASS}
                />
              </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="prop-status">Status *</Label>
                <Select value={newPropertyData.status} onValueChange={(v) => setNewPropertyData(prev => ({ ...prev, status: v }))}>
                  <SelectTrigger className="w-full" id="prop-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Available">Available</SelectItem>
                    <SelectItem value="Reserved">Reserved</SelectItem>
                    <SelectItem value="Sold">Sold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {newPropertyData.type === 'Lot Only' && <div className="space-y-2">
                <Label htmlFor="prop-lot-area">Lot Area (sqm) *</Label>
                <Input id="prop-lot-area" type="number" min={0.01} step="any" required
                  value={newPropertyData.lotArea} placeholder="120" className={FIELD_CLASS}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, lotArea: e.target.value }))} />
              </div>}
              <div className="space-y-2">
                <Label htmlFor="prop-price">Price *</Label>
                {newPropertyData.type === 'Lot Only' ? <Input
                  id="prop-price" readOnly aria-describedby="prop-price-help"
                  value={newPropertyLotTotal == null ? '' : formatCurrency(newPropertyLotTotal)} placeholder="Enter lot area first"
                  className={FIELD_CLASS}
                /> : <CurrencyInput
                  id="prop-price" value={newPropertyData.price}
                  onChange={(raw) => setNewPropertyData((prev) => ({ ...prev, price: raw }))}
                  placeholder="8,500,000" className={FIELD_CLASS}
                />}
                {newPropertyData.type === 'Lot Only' && <p id="prop-price-help" className="text-xs text-muted-foreground">Calculated from lot area and the parcel rate, or the estate estimate of PHP 34,000 per sqm. Confirm the final quote with Philstar.</p>}
              </div>
            </div>

            <div className="space-y-3 rounded-surface border border-border p-4">
              <div className="space-y-2">
                <Label htmlFor="prop-map-input">Google Maps Address or Link</Label>
                <Input
                  id="prop-map-input"
                  value={newPropertyData.mapInput}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, mapInput: e.target.value }))}
                  placeholder="https://maps.google.com/?q=Makati+City"
                  className={FIELD_CLASS}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={resolveFromMapInput} disabled={isResolvingAddress}>
                    {isResolvingAddress ? 'Resolving...' : 'Use Google Maps Address'}
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label id="pick-point-map">Pick Point on Map</Label>
                <div className="h-72 rounded-surface border border-border overflow-hidden bg-muted/30" role="group" aria-labelledby="pick-point-map">
                  {!GOOGLE_MAPS_API_KEY ? (
                    <div className="h-full flex items-center justify-center px-4 text-sm text-muted-foreground text-center">
                      Google Maps API key is missing. Set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` to use map pin selection.
                    </div>
                  ) : mapLoadError ? (
                    <div className="h-full flex items-center justify-center px-4 text-sm text-muted-foreground text-center">
                      Failed to load Google Maps. Check API key and allowed domains.
                    </div>
                  ) : !isMapLoaded ? (
                    <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                      Loading map...
                    </div>
                  ) : (
                    <GoogleMap
                      mapContainerStyle={MAP_CONTAINER_STYLE}
                      center={selectedMapPoint ?? mapCenter}
                      zoom={ESTATE_PICKER_ZOOM}
                      onClick={handleMapClick}
                      onZoomChanged={() => {
                        // The overlay hides the plan below its own detail threshold, so it needs the
                        // real zoom rather than the constant this map opened at.
                        const next = pickerMapRef.current?.getZoom();
                        if (typeof next === 'number') setPickerZoom(next);
                      }}
                      onLoad={(map) => {
                        pickerMapRef.current = map;
                      }}
                      onUnmount={() => {
                        pickerMapRef.current = null;
                      }}
                      options={{
                        mapId: GOOGLE_MAPS_MAP_ID,
                        fullscreenControl: false,
                        mapTypeControl: false,
                        streetViewControl: false,
                        clickableIcons: false,
                        gestureHandling: 'greedy',
                        // Satellite, for the same reason the public site-plan view uses it: a road
                        // map shows almost nothing of a subdivision this size.
                        mapTypeId: 'hybrid',
                      }}
                    >
                      <SitePlanOverlay
                        showPlan
                        zoom={pickerZoom}
                        selectedLotId={pickerLotId}
                        onSelectLot={applyLotSelection}
                      />
                      {selectedMapPoint ? (
                        <AdvancedMarker
                          position={selectedMapPoint}
                          title="Property location, drag to adjust"
                          draggable
                          onDragEnd={handleMarkerDragEnd}
                        />
                      ) : null}
                    </GoogleMap>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Click a parcel on the site plan to place the property on it — that fills the
                  location, lot area and price from the lot record. Clicking bare map or dragging the
                  marker still works for anything off-plan.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="prop-resolved-address">Resolved Address</Label>
                <Input
                  id="prop-resolved-address"
                  value={newPropertyData.resolvedAddress}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, resolvedAddress: e.target.value }))}
                  placeholder="Unit address appears here after map resolve"
                  className={FIELD_CLASS}
                />
                {selectedMapPoint ? (
                  <p className="text-xs text-muted-foreground">
                    Selected coordinates: {selectedMapPoint.lat.toFixed(6)}, {selectedMapPoint.lng.toFixed(6)}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {newPropertyData.type === 'Lot Only' ? (
                <p className="text-sm text-muted-foreground">A Lot Only listing needs no 3D model or stories.</p>
              ) : (
              <div className="space-y-2">
                <Label id="ar-models-group">AR Models (.glb) *</Label>
                <p className="text-xs text-muted-foreground">
                  Uploaded property models are auto-scaled larger than furniture, and each floor keeps a realistic footprint in AR.
                </p>
                {/* A caption over three separately-labelled file inputs, so it names a GROUP
                    rather than a control -- htmlFor would have pointed at only one of them. */}
                <div className="space-y-3" role="group" aria-labelledby="ar-models-group">
                  <div className="space-y-2">
                    <Label htmlFor="prop-model-whole" className="text-xs">
                      Whole *
                    </Label>
                    <FileInput
                      key={`${modelInputKey}-whole`}
                      id="prop-model-whole"
                      accept=".glb,model/gltf-binary"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        if (file && !file.name.toLowerCase().endsWith('.glb')) {
                          toast.error('Only .glb files are supported.');
                          e.target.value = '';
                          setArModelFiles((prev) => ({ ...prev, whole: null }));
                          return;
                        }
                        setArModelFiles((prev) => ({ ...prev, whole: file }));
                      }}
                    />
                  </div>

                  {Array.from(
                    { length: Math.max(1, Math.floor(Number(newPropertyData.stories || 1) || 1)) },
                    (_, idx) => idx + 1
                  ).map((floor) => {
                    const key = `floor_${floor}`;
                    const inputId = `prop-model-${key}`;
                    const selected = arModelFiles[key];
                    return (
                      <div key={key} className="space-y-2">
                        <Label htmlFor={inputId} className="text-xs">
                          Floor {floor} *
                        </Label>
                        <FileInput
                          key={`${modelInputKey}-${key}`}
                          id={inputId}
                          accept=".glb,model/gltf-binary"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            if (file && !file.name.toLowerCase().endsWith('.glb')) {
                              toast.error('Only .glb files are supported.');
                              e.target.value = '';
                              setArModelFiles((prev) => ({ ...prev, [key]: null }));
                              return;
                            }
                            setArModelFiles((prev) => ({ ...prev, [key]: file }));
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="prop-image">Property Image (upload)</Label>
                <FileInput
                  key={`prop-image-${imageInputKey}`}
                  id="prop-image"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (file && !file.type.startsWith('image/')) {
                      toast.error('Only image files are supported.');
                      e.target.value = '';
                      setPropertyImageFile(null);
                      return;
                    }
                    setPropertyImageFile(file);
                  }}
                />
                <p className="text-xs text-muted-foreground">Optional. If omitted, a default image is used.</p>
                {propertyImagePreviewUrl ? (
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={propertyImagePreviewUrl} alt="Property preview" className="mt-2 w-full max-w-sm rounded-control border border-border object-cover" />
                    <Button type="button" size="sm" variant="outline" onClick={() => { setPropertyImageFile(null); setImageInputKey(key => key + 1); }}>
                      Remove selected cover photo
                    </Button>
                  </div>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="prop-gallery">Gallery Images (upload multiple)</Label>
                <FileInput
                  key={`prop-gallery-${galleryInputKey}`}
                  id="prop-gallery"
                  selectedFiles={propertyGalleryFiles}
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    const nonImage = files.find((file) => !file.type.startsWith('image/'));
                    if (nonImage) {
                      toast.error('Only image files are supported.');
                      e.target.value = '';
                      setPropertyGalleryFiles([]);
                      return;
                    }
                    setPropertyGalleryFiles(files);
                  }}
                />
                <p className="text-xs text-muted-foreground">Optional. Adds extra photos to the property gallery tab.</p>
                {propertyGalleryPreviewUrls.length > 0 ? (
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {propertyGalleryPreviewUrls.map((url, idx) => (
                      <div key={url} className="space-y-1">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={`Gallery preview ${idx + 1}`} className="h-20 w-full rounded-control border border-border object-cover" />
                        <Button type="button" size="sm" variant="outline" aria-label={`Remove selected gallery photo ${idx + 1}`}
                          onClick={() => { setPropertyGalleryFiles(files => files.filter((_, index) => index !== idx)); setGalleryInputKey(key => key + 1); }}>Remove</Button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="prop-features">Features (comma-separated)</Label>
                <Input
                  id="prop-features"
                  value={newPropertyData.featuresCsv}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, featuresCsv: e.target.value }))}
                  placeholder="2 Bedrooms, Parking, Gym"
                  className={FIELD_CLASS}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="prop-tags">Tags (comma-separated)</Label>
                <Input
                  id="prop-tags"
                  value={newPropertyData.tagsCsv}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, tagsCsv: e.target.value }))}
                  placeholder="Pet-friendly, Near Mall, Ready for Occupancy"
                  className={FIELD_CLASS}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="prop-description">Description</Label>
              <textarea
                id="prop-description"
                className="w-full rounded-control border border-border bg-background px-3 py-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                rows={2}
                value={newPropertyData.description}
                onChange={(e) => setNewPropertyData((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Mid-rise residential development near transport hubs"
              />
            </div>

            {/* Extended detail fields */}
            <div>
              <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Property Details (optional)</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="prop-bedrooms">Bedrooms</Label>
                  <Input id="prop-bedrooms" type="number" min={0} value={newPropertyData.bedrooms}
                    onChange={(e) => setNewPropertyData((prev) => ({ ...prev, bedrooms: e.target.value }))}
                    placeholder="3" className={FIELD_CLASS} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prop-bathrooms">Bathrooms</Label>
                  <Input id="prop-bathrooms" type="number" min={0} value={newPropertyData.bathrooms}
                    onChange={(e) => setNewPropertyData((prev) => ({ ...prev, bathrooms: e.target.value }))}
                    placeholder="2" className={FIELD_CLASS} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prop-parking">Parking Slots</Label>
                  <Input id="prop-parking" type="number" min={0} value={newPropertyData.parkingSlots}
                    onChange={(e) => setNewPropertyData((prev) => ({ ...prev, parkingSlots: e.target.value }))}
                    placeholder="1" className={FIELD_CLASS} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prop-floor-area">Floor Area (sqm)</Label>
                  <Input id="prop-floor-area" type="number" min={0} value={newPropertyData.floorArea}
                    onChange={(e) => setNewPropertyData((prev) => ({ ...prev, floorArea: e.target.value }))}
                    placeholder="75" className={FIELD_CLASS} />
                </div>
                {newPropertyData.type !== 'Lot Only' && <div className="space-y-2">
                  <Label htmlFor="prop-lot-area">Lot Area (sqm){newPropertyData.type === 'Lot Only' ? ' *' : ''}</Label>
                  <Input id="prop-lot-area" type="number" min={0.01} step="any" required={newPropertyData.type === 'Lot Only'} value={newPropertyData.lotArea}
                    onChange={(e) => setNewPropertyData((prev) => ({ ...prev, lotArea: e.target.value }))}
                    placeholder="120" className={FIELD_CLASS} />
                </div>}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="prop-developer">Developer</Label>
                <Input id="prop-developer" value={newPropertyData.developer}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, developer: e.target.value }))}
                  placeholder="Philstar Marketing & Development" className={FIELD_CLASS} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="prop-completion">Completion Year</Label>
                <Input id="prop-completion" value={newPropertyData.completionYear}
                  onChange={(e) => setNewPropertyData((prev) => ({ ...prev, completionYear: e.target.value }))}
                  placeholder="2026" className={FIELD_CLASS} />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="prop-video">Video Tour URL (YouTube)</Label>
              <Input id="prop-video" value={newPropertyData.videoUrl}
                onChange={(e) => setNewPropertyData((prev) => ({ ...prev, videoUrl: e.target.value }))}
                placeholder="https://www.youtube.com/watch?v=..." className={FIELD_CLASS} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="prop-payment-scheme">Payment Scheme</Label>
              <textarea
                id="prop-payment-scheme"
                className="w-full rounded-control border border-border bg-background px-3 py-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                rows={3}
                value={newPropertyData.paymentScheme}
                onChange={(e) => setNewPropertyData((prev) => ({ ...prev, paymentScheme: e.target.value }))}
                placeholder="20% down payment, balance payable over 10 years at 6% per annum"
              />
            </div>

            <div className="pt-1">
              <Button onClick={createNewProperty} disabled={isUploadingModel}>
                <Plus className="h-4 w-4 mr-2" />
                {isUploadingModel ? 'Uploading...' : 'Save Property'}
              </Button>
            </div>
          </CardContent>
        </Card>
        ) : null}

        {/* Team QA batch 6 (QF-5a): the public Properties & Lots map, for staff. A house opens its edit
            form; a parcel's panel sets its status, and a customer is assigned only through a record. */}
        <Card className="mb-6">
          <CardHeader className="flex flex-col items-center justify-between gap-3 py-4 sm:flex-row">
            <CardTitle>Properties &amp; Lots Map</CardTitle>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setAddingLot(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Add a lot
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowPropertyMap((shown) => !shown)}>
                {showPropertyMap ? 'Hide map' : 'Show map'}
              </Button>
            </div>
          </CardHeader>
          <AddLotDialog open={addingLot} onClose={() => setAddingLot(false)} updatedBy={currentUser.id} houses={properties} />
          {showPropertyMap ? (
            <CardContent>
              {/* No fixed height: PropertyMapView sizes its own Google map, and the 2D plan with a parcel's
                  panel is taller than 600px -- a fixed box let the table below paint over it (QF-5a). */}
              <div>
                <PropertyMapView
                  properties={properties}
                  hideLinkedPins
                  onPropertySelect={(picked) => {
                    const property = properties.find((entry) => entry.id === picked.id);
                    if (!property) return;
                    setPropertiesPage(Math.floor(properties.indexOf(property) / LIST_PAGE_SIZE) + 1);
                    startEditingProperty(property);
                    setShowPropertyMap(false);
                  }}
                  lotExtra={(lot) => {
                    const linked = lot.propertyId ? properties.find((entry) => entry.id === lot.propertyId) : undefined;
                    const holder = linked ? propertyHolders.get(linked.id) : null;
                    return (
                      <div className="space-y-3 border-t border-border pt-3">
                        <div className="space-y-1">
                          <Label htmlFor={`lot-status-${lot.id}`}>Lot status</Label>
                          <Select
                            value={lot.status}
                            disabled={isPending(`lot-${lot.id}`)}
                            onValueChange={(value) => void saveLotStatus(lot.id, value as LotStatus)}
                          >
                            <SelectTrigger id={`lot-status-${lot.id}`}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {LOT_STATUSES.map((status) => (
                                <SelectItem key={status} value={status}>
                                  {status === 'not-available' ? 'Not available' : status.charAt(0).toUpperCase() + status.slice(1)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        {linked ? (
                          holder ? (
                            <p className="text-sm text-muted-foreground">{describeHolder(holder)} {howToFree(holder)}</p>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                pendingReservationPropertyId = linked.id;
                                router.push(getPathForPage('clients', currentUser));
                              }}
                            >
                              Assign a customer (record a reservation)
                            </Button>
                          )
                        ) : (
                          <p className="text-xs text-muted-foreground">No house design is linked to this lot.</p>
                        )}
                      </div>
                    );
                  }}
                />
              </div>
            </CardContent>
          ) : null}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Property and Lot Pricing</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingProperties ? (
              <p className="text-sm text-muted-foreground">Loading properties...</p>
            ) : null}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pricingPage.rows.flatMap((row) => (row.kind === 'property' ? [row.property] : [])).map((property) => (
                  <React.Fragment key={property.id}>
                    <TableRow inert={isSavingPropertyEdits && editingProperty === property.id ? true : undefined}>
                      <TableCell className="font-medium">
                        {editingProperty === property.id ? (
                          <Input
                            value={editingPropertyData?.name ?? property.name}
                            onChange={(e) =>
                              setEditingPropertyData((prev) =>
                                prev ? { ...prev, name: e.target.value } : { ...property, name: e.target.value }
                              )
                            }
                            className="w-full"
                          />
                        ) : (
                          property.name
                        )}
                      </TableCell>
                      <TableCell>
                        {editingProperty === property.id ? (
                          <Input
                            value={editingPropertyData?.location ?? property.location}
                            onChange={(e) =>
                              setEditingPropertyData((prev) =>
                                prev ? { ...prev, location: e.target.value } : { ...property, location: e.target.value }
                              )
                            }
                            className="w-full"
                          />
                        ) : (
                          property.location
                        )}
                      </TableCell>
                      <TableCell>
                        {editingProperty === property.id ? (
                          <Input
                            value={editingPropertyData?.type ?? property.type}
                            onChange={(e) =>
                              setEditingPropertyData((prev) =>
                                prev ? { ...prev, type: e.target.value } : { ...property, type: e.target.value }
                              )
                            }
                            className="w-full"
                          />
                        ) : (
                          property.type
                        )}
                      </TableCell>
                      <TableCell>
                        {editingProperty === property.id ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <CurrencyInput
                              value={
                                editingPropertyData?.priceInput ??
                                (editingPropertyData?.price ? String(editingPropertyData.price) : String(property.price))
                              }
                              onChange={(raw) =>
                                setEditingPropertyData((prev) =>
                                  prev
                                    ? { ...prev, priceInput: raw }
                                    : { ...property, priceInput: raw }
                                )
                              }
                              className="w-32"
                            />
                          </div>
                        ) : (
                          <span>{formatPeso(property.price)}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {editingProperty === property.id ? (
                          <Select
                            value={editingPropertyData?.status ?? property.status}
                            onValueChange={(v) =>
                              setEditingPropertyData((prev) =>
                                prev
                                  ? { ...prev, status: v as PropertyRecord['status'] }
                                  : { ...property, status: v as PropertyRecord['status'] }
                              )
                            }
                          >
                            <SelectTrigger aria-label="Property status" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Available" disabled={Boolean(propertyHolders.get(property.id))}>Available</SelectItem>
                              <SelectItem value="Reserved">Reserved</SelectItem>
                              <SelectItem value="Sold">Sold</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          <Select
                            value={property.status}
                            disabled={isPending(`status-${property.id}`)}
                            onValueChange={(value) => saveListingStatus(property, value as PropertyRecord['status'])}
                          >
                            <SelectTrigger className="w-36" aria-label={`Status of ${property.name}`}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {(['Available', 'Reserved', 'Sold'] as const).map((value) => (
                                <SelectItem key={value} value={value} disabled={value === 'Available' && Boolean(propertyHolders.get(property.id))}>
                                  <PropertyStatus status={value} />
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                        {/* Team QA 2026-10-27 (QC-11): who holds it, so "Available" never hides a holder. */}
                        {propertyHolders.get(property.id) ? (
                          <p className="mt-1 max-w-48 whitespace-normal break-words text-xs text-muted-foreground">
                            {describeHolder(propertyHolders.get(property.id)!)}
                          </p>
                        ) : null}
                        {/* Team QA 2026-10-27 (batch 5, QE-1): a reservation or payment hold is released
                            here; a schedule is released with Unlink on the customer's Linked Schedules. */}
                        {propertyHolders.get(property.id) && propertyHolders.get(property.id)!.via !== 'schedule' ? (
                          <ConfirmDestructive
                            title={`Cancel the reservation on ${property.name}?`}
                            description={
                              <>
                                This releases {propertyHolders.get(property.id)!.customerName?.trim() || 'the customer'}&apos;s
                                hold and makes the house Available again. Payments already recorded stay in the ledger and
                                on the customer&apos;s Balance; record a refund separately if money is returned. The customer
                                is notified.
                              </>
                            }
                            confirmLabel="Cancel reservation"
                            trigger={
                              <Button
                                size="sm"
                                variant="outline"
                                className="mt-1 h-7 px-2 text-xs text-destructive"
                                disabled={cancellingReservationFor === property.id}
                              >
                                {cancellingReservationFor === property.id ? 'Saving…' : 'Cancel reservation'}
                              </Button>
                            }
                            onConfirm={() => void cancelReservation(property, propertyHolders.get(property.id)!)}
                          />
                        ) : null}
                      </TableCell>
                      <TableCell className="space-x-2">
                        {editingProperty === property.id ? (
                          <>
                            <Button size="sm" onClick={savePropertyEdits} disabled={isSavingPropertyEdits}>
                              <Save className="mr-1 h-4 w-4" />
                              {isSavingPropertyEdits ? 'Saving...' : 'Save'}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isSavingPropertyEdits}
                              onClick={() => {
                                setEditingProperty(null);
                                setEditingPropertyData(null);
                                setHasEditingPointSelection(false);
                                setEditingGalleryFiles([]);
                                setEditingGalleryInputKey((key) => key + 1);
                                setEditingArModelFiles({});
                              }}
                            >
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isSavingPropertyEdits}
                            aria-label={`Edit property ${property.name}`}
                            onClick={() => startEditingProperty(property)}
                          >
                            <Edit className="mr-1 h-4 w-4" />
                            Edit
                          </Button>
                        )}
                        <ConfirmDestructive
                          title="Delete this property?"
                          description={
                            <>
                              This permanently removes {property.name} from the public listings and from every
                              customer&apos;s saved properties. It cannot be undone; to bring it back, list it
                              again.
                            </>
                          }
                          confirmLabel="Delete property"
                          trigger={
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Delete property ${property.name}`}
                              className="text-destructive"
                              disabled={isPending(property.id) || isSavingPropertyEdits}
                            >
                              <Trash2 className="mr-1 h-4 w-4" />
                              Delete
                            </Button>
                          }
                          onConfirm={() => void deleteProperty(property.id)}
                        />
                      </TableCell>
                    </TableRow>
                    {editingProperty === property.id ? (
                      <TableRow inert={isSavingPropertyEdits ? true : undefined} aria-busy={isSavingPropertyEdits}>
                        <TableCell colSpan={6}>
                          <div className="space-y-3 rounded-control border border-border p-3">
                            <div className="space-y-2">
                              <Label htmlFor="google-maps-address-or-link">Google Maps Address or Link</Label>
                              <Input id="google-maps-address-or-link"
                                value={editingPropertyData?.mapInput ?? ''}
                                onChange={(e) =>
                                  setEditingPropertyData((prev) =>
                                    prev ? { ...prev, mapInput: e.target.value } : prev
                                  )
                                }
                                placeholder="https://maps.google.com/?q=Makati+City"
                                className={FIELD_CLASS}
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={resolveEditingFromMapInput}
                                disabled={isResolvingAddress}
                              >
                                {isResolvingAddress ? 'Resolving...' : 'Use Google Maps Address'}
                              </Button>
                            </div>

                            <div className="space-y-2">
                              <Label id="pick-point-map-edit">Pick Point on Map</Label>
                              <div className="h-64 rounded-surface border border-border overflow-hidden bg-muted/30">
                                {!GOOGLE_MAPS_API_KEY ? (
                                  <div className="h-full flex items-center justify-center px-4 text-sm text-muted-foreground text-center">
                                    Google Maps API key is missing. Set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` to use map pin selection.
                                  </div>
                                ) : mapLoadError ? (
                                  <div className="h-full flex items-center justify-center px-4 text-sm text-muted-foreground text-center">
                                    Failed to load Google Maps. Check API key and allowed domains.
                                  </div>
                                ) : !isMapLoaded ? (
                                  <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                                    Loading map...
                                  </div>
                                ) : (
                                  <GoogleMap
                                    mapContainerStyle={MAP_CONTAINER_STYLE}
                                    center={selectedEditingMapPoint ?? editingMapCenter}
                                    zoom={ESTATE_PICKER_ZOOM}
                                    onClick={handleEditingMapClick}
                                    options={{
                                      mapId: GOOGLE_MAPS_MAP_ID,
                                      fullscreenControl: false,
                                      mapTypeControl: false,
                                      streetViewControl: false,
                                      clickableIcons: false,
                                      gestureHandling: 'greedy',
                                      // The create form's view: satellite with the estate plan, so the pin is
                                      // read against the parcels customers see (QF-5).
                                      mapTypeId: 'hybrid',
                                    }}
                                  >
                                    <SitePlanOverlay showPlan zoom={ESTATE_PICKER_ZOOM} />
                                    {selectedEditingMapPoint ? (
                                      <AdvancedMarker
                                        position={selectedEditingMapPoint}
                                        title="Property location, drag to adjust"
                                        draggable
                                        onDragEnd={handleEditingMarkerDragEnd}
                                      />
                                    ) : null}
                                  </GoogleMap>
                                )}
                              </div>
                            </div>

                            <div className="space-y-2">
                              <Label htmlFor="resolved-address">Resolved Address</Label>
                              <Input id="resolved-address"
                                value={editingPropertyData?.mapAddress ?? ''}
                                onChange={(e) =>
                                  setEditingPropertyData((prev) =>
                                    prev ? { ...prev, mapAddress: e.target.value } : prev
                                  )
                                }
                                placeholder="Unit address appears here after map resolve"
                                className={FIELD_CLASS}
                              />
                              {selectedEditingMapPoint ? (
                                <p className="text-xs text-muted-foreground">
                                  Selected coordinates: {selectedEditingMapPoint.lat.toFixed(6)}, {selectedEditingMapPoint.lng.toFixed(6)}
                                </p>
                              ) : null}
                            </div>

                            <div className="space-y-2">
                              <Label htmlFor="features-comma-separated">Features (comma-separated)</Label>
                              <Input id="features-comma-separated"
                                value={editingPropertyData?.featuresCsv ?? ''}
                                onChange={(e) =>
                                  setEditingPropertyData((prev) =>
                                    prev ? { ...prev, featuresCsv: e.target.value } : prev
                                  )
                                }
                                placeholder="3 Bedrooms, 2 Bathrooms, 2 Car Garage"
                                className={FIELD_CLASS}
                              />
                            </div>
                            {/* Team QA batch 6 (QF-6): the create form's details, editable here too. */}
                            <div>
                              <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Property Details (optional)</p>
                              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                                {PROPERTY_DETAIL_NUMBER_FIELDS.map(([key, label, decimals]) => (
                                  <div key={key} className="space-y-2">
                                    <Label htmlFor={`prop-edit-${key}`}>{label}</Label>
                                    <Input id={`prop-edit-${key}`} type="number" min={0} step={decimals ? 'any' : 1}
                                      value={editingPropertyData?.[key] ?? ''}
                                      onChange={(e) => {
                                        const n = decimals ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
                                        setEditingPropertyData((prev) => (prev ? { ...prev, [key]: Number.isFinite(n) && n > 0 ? n : undefined } : prev));
                                      }}
                                      className={FIELD_CLASS} />
                                  </div>
                                ))}
                              </div>
                              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                                {PROPERTY_DETAIL_TEXT_FIELDS.map(([key, label]) => (
                                  <div key={key} className="space-y-2">
                                    <Label htmlFor={`prop-edit-${key}`}>{label}</Label>
                                    <Input id={`prop-edit-${key}`} value={editingPropertyData?.[key] ?? ''}
                                      onChange={(e) => setEditingPropertyData((prev) => (prev ? { ...prev, [key]: e.target.value } : prev))}
                                      className={FIELD_CLASS} />
                                  </div>
                                ))}
                              </div>
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="prop-edit-gallery">Add Gallery Images (upload multiple)</Label>
                              {editingPropertyData?.image && !isPropertyPhotoPlaceholder(editingPropertyData.image) ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs text-muted-foreground">Cover photo</span>
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={editingPropertyData.image} alt="Current property cover" className="h-16 w-16 rounded-control border border-border object-cover" />
                                  <Button type="button" size="sm" variant="outline" disabled={isSavingPropertyEdits}
                                    onClick={() => setEditingPropertyData(prev => prev ? { ...prev, ...removePropertyPhoto(prev, prev.image) } : prev)}>
                                    Remove cover photo
                                  </Button>
                                </div>
                              ) : null}
                              {(editingPropertyData?.images?.length ?? 0) > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                  {editingPropertyData?.images?.map((url, idx) => (
                                    <div key={`${url}-${idx}`} className="space-y-1">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img src={url} alt={`Existing gallery photo ${idx + 1}`}
                                        className="h-16 w-16 rounded-control border border-border object-cover" />
                                      <Button type="button" size="sm" variant="outline" disabled={isSavingPropertyEdits}
                                        aria-label={`Remove gallery photo ${idx + 1}`}
                                        onClick={() => setEditingPropertyData(prev => prev ? { ...prev, ...removePropertyPhoto(prev, url) } : prev)}>
                                        Remove
                                      </Button>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <EmptyState compact icon={Images} title="No gallery photos yet." />
                              )}
                              <FileInput
                                key={`prop-edit-gallery-${editingGalleryInputKey}`}
                                id="prop-edit-gallery"
                                selectedFiles={editingGalleryFiles}
                                accept="image/*"
                                multiple
                                onChange={(e) => {
                                  const files = Array.from(e.target.files ?? []);
                                  const nonImage = files.find((file) => !file.type.startsWith('image/'));
                                  if (nonImage) {
                                    toast.error('Only image files are supported.');
                                    e.target.value = '';
                                    setEditingGalleryFiles([]);
                                    return;
                                  }
                                  setEditingGalleryFiles(files);
                                }}
                              />
                              {editingGalleryFiles.length > 0 ? (
                                <>
                                  <p className="text-xs text-muted-foreground">
                                    Adding {editingGalleryFiles.length} new image
                                    {editingGalleryFiles.length === 1 ? '' : 's'} on Save. Removed photos stay removed.
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    {editingGalleryPreviewUrls.map((url, idx) => (
                                      <div key={url} className="space-y-1">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={url} alt={`New gallery photo preview ${idx + 1}`}
                                          className="h-16 w-16 rounded-control border border-border object-cover" />
                                        <Button type="button" size="sm" variant="outline" disabled={isSavingPropertyEdits}
                                          aria-label={`Remove new gallery photo ${idx + 1}`}
                                          onClick={() => { setEditingGalleryFiles(files => files.filter((_, index) => index !== idx)); setEditingGalleryInputKey(key => key + 1); }}>
                                          Remove
                                        </Button>
                                      </div>
                                    ))}
                                  </div>
                                </>
                              ) : (
                                <p className="text-xs text-muted-foreground">
                                  Photo changes apply on Save. Cancel keeps the saved gallery.
                                </p>
                              )}
                            </div>
                            <div className="space-y-2" role="group" aria-labelledby="prop-edit-ar-models">
                              <Label id="prop-edit-ar-models">3D / AR Models (.glb)</Label>
                              <p className="text-xs text-muted-foreground">
                                Choose a file only for a model that is wrong or missing; it replaces that slot on Save.
                                Customers&apos; saved furniture layouts for a replaced floor may need placing again.
                              </p>
                              <div className="grid gap-3 sm:grid-cols-2">
                                {propertyArVariantKeys(editingPropertyData?.stories, editingPropertyData?.arModels).map((key) => {
                                  const inputId = `prop-edit-model-${key}`;
                                  const hasModel = !!editingPropertyData?.arModels?.[key]?.url;
                                  const chosen = editingArModelFiles[key];
                                  return (
                                    <div key={key} className="space-y-1">
                                      <Label htmlFor={inputId} className="text-xs">
                                        {arVariantLabel(key)}
                                      </Label>
                                      <FileInput
                                        key={`prop-edit-model-${editingGalleryInputKey}-${key}`}
                                        id={inputId}
                                        accept=".glb,model/gltf-binary"
                                        onChange={(e) => {
                                          const file = e.target.files?.[0] ?? null;
                                          if (file && !file.name.toLowerCase().endsWith('.glb')) {
                                            toast.error('Only .glb files are supported.');
                                            e.target.value = '';
                                            setEditingArModelFiles((prev) => ({ ...prev, [key]: null }));
                                            return;
                                          }
                                          setEditingArModelFiles((prev) => ({ ...prev, [key]: file }));
                                        }}
                                      />
                                      <p className="text-xs text-muted-foreground">
                                        {chosen
                                          ? `Replaces the current model with ${chosen.name} on Save.`
                                          : hasModel
                                            ? 'Current model kept.'
                                            : 'No model yet.'}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </React.Fragment>
                ))}
                {pricingPage.rows.flatMap((row) => (row.kind === 'lot' ? [row.lot] : [])).map((lot) => {
                  const total = lotTotalPrice(lot);
                  return (
                    <TableRow key={lot.id}>
                      <TableCell className="font-medium">{lotLabel(lot)}</TableCell>
                      <TableCell className="figure">{formatLotArea(lot.areaSqm)}</TableCell>
                      <TableCell>Lot</TableCell>
                      <TableCell className="figure">{total === null ? 'Not recorded' : formatPeso(total)}</TableCell>
                      <TableCell>
                        <Select
                          value={lot.status}
                          disabled={isPending(`lot-${lot.id}`)}
                          onValueChange={(value) => void saveLotStatus(lot.id, value as LotStatus)}
                        >
                          <SelectTrigger className="w-36" aria-label={`Status of ${lotLabel(lot)}`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {LOT_STATUSES.map((status) => (
                              <SelectItem key={status} value={status}>
                                {status === 'not-available' ? 'Not available' : status.charAt(0).toUpperCase() + status.slice(1)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        {lotDeleteBlock(lot) ? (
                          <span className="text-xs text-muted-foreground">{lotDeleteBlock(lot)}</span>
                        ) : (
                          <ConfirmDestructive
                            title={`Delete ${lotLabel(lot)}?`}
                            description="This takes the lot off the site plan on the website and the app. To bring it back, add it again from the plan."
                            confirmLabel="Delete lot"
                            trigger={
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Delete ${lotLabel(lot)}`}
                                className="text-destructive"
                                disabled={isPending(`remove-lot-${lot.id}`)}
                              >
                                <Trash2 className="mr-1 h-4 w-4" />
                                Delete
                              </Button>
                            }
                            onConfirm={() => void removeLot(lot)}
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pager view={pricingPage} onPage={setPropertiesPage} />
          </CardContent>
        </Card>

        {showAddFurniture ? (
        <Card className="mt-6" id="add-furniture-form">
          <CardHeader>
            <CardTitle>Add Furniture</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label htmlFor="furniture-category">Category *</Label>
                <Input
                  id="furniture-category"
                  value={newFurnitureData.category}
                  onChange={(e) => setNewFurnitureData((prev) => ({ ...prev, category: e.target.value }))}
                  placeholder="Sofa, Dining Table, Bed"
                  className={FIELD_CLASS}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="furniture-price">Price *</Label>
                <CurrencyInput
                  id="furniture-price"
                  value={newFurnitureData.price}
                  onChange={(raw) => setNewFurnitureData((prev) => ({ ...prev, price: raw }))}
                  placeholder="50,000"
                  className={FIELD_CLASS}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="furniture-status">Status *</Label>
                <Select value={newFurnitureData.status} onValueChange={(v) => setNewFurnitureData(prev => ({ ...prev, status: v as FurnitureRecord['status'] }))}>
                  <SelectTrigger className="w-full" id="furniture-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Available">Available</SelectItem>
                    <SelectItem value="Reserved">Reserved</SelectItem>
                    <SelectItem value="Sold">Sold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="furniture-model">GLB File *</Label>
                <p className="text-xs text-muted-foreground">
                  Furniture AR size is set automatically from the category so chairs, beds, sofas, and decor stay proportionate to the floor model.
                </p>
                <FileInput
                  key={`furniture-model-${furnitureModelInputKey}`}
                  id="furniture-model"
                  accept=".glb,model/gltf-binary"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (file && !file.name.toLowerCase().endsWith('.glb')) {
                      toast.error('Only .glb files are supported.');
                      e.target.value = '';
                      setFurnitureModelFile(null);
                      return;
                    }
                    setFurnitureModelFile(file);
                  }}
                />
              </div>
            </div>
            <Button onClick={createNewFurniture} disabled={isUploadingFurniture}>
              <Plus className="h-4 w-4 mr-2" />
              {isUploadingFurniture ? 'Uploading...' : 'Save Furniture'}
            </Button>
          </CardContent>
        </Card>
        ) : null}

        <Card className="mt-6">
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Furniture Inventory</CardTitle>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select value={furnitureCategory} onValueChange={(v) => { setFurnitureCategory(v); setFurniturePage(1); }}>
                <SelectTrigger className="sm:w-44" aria-label="Filter by category"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {[...new Set(furnitures.map((item) => item.category).filter(Boolean))].sort().map((category) => (
                    <SelectItem key={category} value={category}>{category}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={furnitureStatus} onValueChange={(v) => { setFurnitureStatus(v); setFurniturePage(1); }}>
                <SelectTrigger className="sm:w-40" aria-label="Filter by status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {[...new Set(furnitures.map((item) => item.status).filter(Boolean))].sort().map((status) => (
                    <SelectItem key={status} value={status}>{status}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                value={furnitureSearch}
                onChange={(e) => { setFurnitureSearch(e.target.value); setFurniturePage(1); }}
                placeholder="Search by name"
                className={`sm:w-56 ${FIELD_CLASS}`}
              />
            </div>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-muted-foreground">
              {filteredFurnitures.length === 0
                ? `Showing 0 of ${furnitures.length} items`
                : `Showing ${furniturePageView.from}-${furniturePageView.to} of ${filteredFurnitures.length} items${filteredFurnitures.length === furnitures.length ? '' : ` (${furnitures.length} in all)`}`}
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredFurnitures.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-sm text-muted-foreground">
                      {furnitures.length === 0 ? 'No furnitures yet.' : 'No furniture matches the current search.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  furniturePageView.rows.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">{item.name ?? '—'}</TableCell>
                      <TableCell>
                        {editingFurniture === item.id ? (
                          <Input
                            value={editingFurnitureData?.category ?? item.category}
                            onChange={(e) =>
                              setEditingFurnitureData((prev) =>
                                prev ? { ...prev, category: e.target.value } : prev
                              )
                            }
                            className="w-full"
                          />
                        ) : (
                          item.category
                        )}
                      </TableCell>
                      <TableCell>
                        {editingFurniture === item.id ? (
                          <CurrencyInput
                            value={editingFurnitureData?.priceInput ?? String(item.price)}
                            onChange={(raw) =>
                              setEditingFurnitureData((prev) =>
                                prev ? { ...prev, priceInput: raw } : prev
                              )
                            }
                            className="w-32"
                          />
                        ) : (
                          formatPeso(item.price)
                        )}
                      </TableCell>
                      <TableCell>
                        {editingFurniture === item.id ? (
                          <Select
                            value={editingFurnitureData?.status ?? item.status}
                            onValueChange={(v) =>
                              setEditingFurnitureData((prev) =>
                                prev ? { ...prev, status: v as FurnitureRecord['status'] } : prev
                              )
                            }
                          >
                            <SelectTrigger aria-label="Furniture status" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Available">Available</SelectItem>
                              <SelectItem value="Reserved">Reserved</SelectItem>
                              <SelectItem value="Sold">Sold</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          <PropertyStatus status={item.status} />
                        )}
                      </TableCell>
                      <TableCell>
                        {editingFurniture === item.id ? (
                          <div className="space-y-2">
                            {(editingFurnitureData?.modelUrl || editingFurnitureData?.glbUrl) ? (
                              <a
                                href={editingFurnitureData?.modelUrl ?? editingFurnitureData?.glbUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-primary-ink hover:underline"
                              >
                                Current GLB
                              </a>
                            ) : (
                              <EmptyState compact icon={Box} title="No model uploaded" />
                            )}
                            <FileInput
                              key={`furniture-edit-model-${editingFurnitureModelInputKey}`}
                              accept=".glb,model/gltf-binary"
                              onChange={(e) => {
                                const file = e.target.files?.[0] ?? null;
                                if (file && !file.name.toLowerCase().endsWith('.glb')) {
                                  toast.error('Only .glb files are supported.');
                                  e.target.value = '';
                                  setEditingFurnitureModelFile(null);
                                  return;
                                }
                                setEditingFurnitureModelFile(file);
                              }}
                            />
                            {editingFurnitureModelFile ? (
                              <p className="text-xs text-muted-foreground">New file: {editingFurnitureModelFile.name}</p>
                            ) : null}
                          </div>
                        ) : item.modelUrl ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="link"
                            className="h-auto p-0 text-primary-ink"
                            onClick={() => setViewingFurniture(item)}
                          >
                            View 3D
                          </Button>
                        ) : (
                          <span className="text-sm text-muted-foreground">No model</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {editingFurniture === item.id ? (
                          <div className="flex items-center gap-2">
                            <Button size="sm" onClick={saveFurnitureEdits} disabled={isSavingFurnitureEdit}>
                              <Save className="mr-1 h-4 w-4" />
                              Save
                            </Button>
                            <Button size="sm" variant="outline" onClick={cancelFurnitureEdit}>
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Edit furniture ${item.name ?? item.category}`}
                              onClick={() => startFurnitureEdit(item)}
                            >
                              <Edit className="mr-1 h-4 w-4" />
                              Edit
                            </Button>
                            <ConfirmDestructive
                              title="Delete this furniture model?"
                              description={
                                <>
                                  This removes {item.category} from the AR catalogue for every customer on Android,
                                  including anyone who has already placed it in a saved layout. It cannot be undone.
                                </>
                              }
                              confirmLabel="Delete model"
                              trigger={
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Delete furniture ${item.name ?? item.category}`}
                                  className="text-destructive"
                                  disabled={isPending(item.id)}
                                >
                                  <Trash2 className="mr-1 h-4 w-4" />
                                  Delete
                                </Button>
                              }
                              onConfirm={() => void deleteFurniture(item.id)}
                            />
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            <Pager view={furniturePageView} onPage={setFurniturePage} />
          </CardContent>
        </Card>
        <FurnitureModelDialog item={viewingFurniture} onOpenChange={(open) => { if (!open) setViewingFurniture(null); }} />
      </div>
    );
  }

  // Default dashboard view
  return (
    <>
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        eyebrow="Accountant"
        title="Accountant Dashboard"
        description="Payments, schedules, quotations and requests across every customer at a glance."
      />

      {/* Mock defense 2026-10-21 (M20, M21): the scope's §7.4 order -- customers, account
          balances, properties, available units, recent transactions, property summaries -- with
          the summary tiles first and the graphs last. */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={dashboardSearch}
            onChange={(e) => setDashboardSearch(e.target.value)}
            placeholder="Search customers, transactions, or payment schedules"
            className="pl-10"
          />
        </div>
        <Select
          value={dashboardSearchFilter}
          onValueChange={(v) => setDashboardSearchFilter(v as typeof dashboardSearchFilter)}
        >
          <SelectTrigger aria-label="Filter recent activity" className="w-full sm:w-56">
            <SelectValue placeholder="Filter" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everything</SelectItem>
            <SelectItem value="clients">Customers only</SelectItem>
            <SelectItem value="transactions">Transactions only</SelectItem>
            <SelectItem value="schedules">Payment schedules only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="mb-10 stat-strip grid grid-cols-1 rounded-surface border border-border bg-card sm:grid-cols-2 lg:grid-cols-4">
        {/* Mock defense 2026-10-21 (M4): "Total Customers" counted only the active ones. */}
        <button
          type="button"
          onClick={() => {
            setDashboardSearchFilter('clients');
            scrollToSection(clientsRef);
          }}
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
          onClick={() => {
            setDashboardSearchFilter('clients');
            scrollToSection(clientsRef);
          }}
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
          onClick={() => {
            setDashboardSearchFilter('all');
            scrollToSection(balancesRef);
          }}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Outstanding Due</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{formatPeso(totalOutstandingDue)}</p>
            <p className="text-xs text-muted-foreground">Active scheduled receivables</p>
          </div>
          <Banknote className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => {
            setDashboardSearchFilter('all');
            scrollToSection(propertySummaryRef);
          }}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Properties</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{properties.length}</p>
            <p className="text-xs text-muted-foreground">All listings</p>
          </div>
          <Building className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => {
            setDashboardSearchFilter('all');
            scrollToSection(availableUnitsRef);
          }}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Available Units</p>
            <p className="figure mt-1 text-2xl font-semibold text-foreground">{properties.filter((property) => property.status === 'Available').length}</p>
            <p className="text-xs text-muted-foreground">Listed as available</p>
          </div>
          <Building className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => {
            setDashboardSearchFilter('transactions');
            scrollToSection(propertiesRef);
          }}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Transactions</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{financialTransactions.length}</p>
            <p className="text-xs text-muted-foreground">Ledger entries recorded</p>
          </div>
          <Building className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => {
            setDashboardSearchFilter('schedules');
            scrollToSection(unitsRef);
          }}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Overdue Schedules</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{overdueScheduleCount}</p>
            <p className="text-xs text-muted-foreground">Schedules needing follow-up</p>
          </div>
          <Building className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:[&>*:last-child:nth-child(odd)]:col-span-2 [&>div>[data-slot=card]]:h-full">
        {(dashboardSearchFilter === 'all' || dashboardSearchFilter === 'clients') && (
          <div ref={clientsRef} className="scroll-mt-24">
            <Card>
              <CardHeader>
                <CardTitle>Recent Customers</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {/* QA #5: four rows, then "Show all (N)" in place; a typed search shows every match. */}
                  <ExpandableList
                    items={dashboardFilteredClients}
                    label="clients"
                    showAll={dashboardSearch.trim() !== ''}
                    className="space-y-3"
                    renderItem={(client) => (
                      <div key={client.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium">{client.name}</p>
                          <p className="text-sm text-muted-foreground">{formatPeso(client.available ?? client.balance)}</p>
                        </div>
                        <DomainStatus domain="account" status={client.status} />
                      </div>
                    )}
                  />
                  {clients.length === 0 ? (
                    <EmptyState compact icon={Users} title="No customers yet." />
                  ) : dashboardFilteredClients.length === 0 ? (
                    <EmptyState compact icon={SearchX} title="No customers match your search." />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {dashboardSearchFilter === 'all' && (
          <div ref={balancesRef} className="scroll-mt-24">
            <Card>
              <CardHeader>
                <CardTitle>Financial Snapshot</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <div>Combined Available: {formatPeso(totalAvailableBalance)}</div>
                <div>Reserved Amount: {formatPeso(totalReservedAmount)}</div>
                <div>Outstanding Due: {formatPeso(totalOutstandingDue)}</div>
                <div>Total Credits: {formatPeso(totalCredits)}</div>
                <div>Total Debits: {formatPeso(totalDebits)}</div>
                <div>Overdue Schedules: {overdueScheduleCount}</div>
              </CardContent>
            </Card>
          </div>
        )}

        {dashboardSearchFilter === 'all' && (
          <div ref={availableUnitsRef} className="scroll-mt-24">
            <Card>
              <CardHeader>
                <CardTitle>Available Units</CardTitle>
              </CardHeader>
              <CardContent>
                {properties.filter((property) => property.status === 'Available').length === 0 ? (
                  <EmptyState compact icon={Building} title="No available units right now." />
                ) : (
                  <ExpandableList
                    items={properties.filter((property) => property.status === 'Available')}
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
        )}

        {(dashboardSearchFilter === 'all' || dashboardSearchFilter === 'transactions') && (
          <div ref={propertiesRef} className="scroll-mt-24">
            <Card>
              <CardHeader>
                <CardTitle>Recent Transactions</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <ExpandableList
                    items={dashboardFilteredTransactions}
                    label="transactions"
                    showAll={dashboardSearch.trim() !== ''}
                    className="space-y-3"
                    renderItem={(transaction) => (
                      <div key={transaction.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium">{transaction.description}</p>
                          <p className="text-sm text-muted-foreground">
                            {transaction.customerName ?? getClientDisplayName(transaction.customerId)} /{' '}
                            <span className="figure">{formatDate(transaction.recordedDate)}</span>
                          </p>
                        </div>
                        <Badge variant={transaction.amount >= 0 ? 'default' : 'secondary'}>
                          {transaction.amount >= 0 ? '+' : '-'}
                          {formatPeso(Math.abs(transaction.amount))}
                        </Badge>
                      </div>
                    )}
                  />
                  {financialTransactions.length === 0 ? (
                    <EmptyState compact icon={Receipt} title="No transactions recorded yet." />
                  ) : dashboardFilteredTransactions.length === 0 ? (
                    <EmptyState compact icon={SearchX} title="No transactions match your search." />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {(dashboardSearchFilter === 'all' || dashboardSearchFilter === 'schedules') && (
          <div ref={unitsRef} className="scroll-mt-24 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Active Payment Schedules</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <ExpandableList
                    items={dashboardFilteredSchedules}
                    label="payment schedules"
                    showAll={dashboardSearch.trim() !== ''}
                    className="space-y-3"
                    renderItem={(schedule) => (
                      <div key={schedule.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium">
                            {schedule.customerName ?? getClientDisplayName(schedule.customerId)}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {schedule.propertyName ?? getPropertyDisplayName(schedule.propertyId)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <DomainStatus
                            domain="schedule"
                            status={isScheduleOverdue(schedule) ? 'overdue' : 'active'}
                            label={isScheduleOverdue(schedule) ? 'Overdue' : 'Active'}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => sendPaymentReminder(schedule)}
                            disabled={sendingReminderFor === schedule.id}
                          >
                            <Bell className="h-3 w-3 mr-1" />
                            {sendingReminderFor === schedule.id ? 'Sending…' : 'Remind'}
                          </Button>
                        </div>
                      </div>
                    )}
                  />
                  {paymentSchedules.length === 0 ? (
                    <EmptyState compact icon={CalendarClock} title="No payment schedules yet." />
                  ) : dashboardFilteredSchedules.length === 0 ? (
                    <EmptyState compact icon={SearchX} title="No payment schedules match your search." />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {dashboardSearchFilter === 'all' && (
          <div ref={propertySummaryRef} className="scroll-mt-24 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Property Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <PropertySummary properties={properties} className="grid grid-cols-2 gap-3 sm:grid-cols-4" />
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <div className="mt-10 space-y-4">
        <h2 className="font-display text-xl font-semibold text-foreground">Analytics</h2>
        <AnalyticsSection>
          <CurrencyTrend
            title="Payments received per month"
            // Says why this total sits below Total Credits, which counts reservation fees too.
            eyebrow="Reservation fees not included"
            points={analytics.paymentsTrend}
            emptyNote="No payments recorded yet. The transactions ledger is empty."
          />
          <TrendLine
            title="Transactions per month"
            points={analytics.transactionsTrend}
            emptyNote="No transactions recorded yet."
          />
          <CategoryBars
            title="Transactions by type"
            points={analytics.transactionsByType}
            emptyNote="No transactions recorded yet."
          />
          <CategoryBars
            title="Transactions by status"
            points={analytics.transactionsByStatus}
            emptyNote="No transactions recorded yet."
          />
          <CategoryBars
            title="Quotations by status"
            points={analytics.quotationsByStatus}
            emptyNote="No quotations issued yet."
          />
          <CategoryBars
            title="Document requests by status"
            points={analytics.docRequestsByStatus}
            emptyNote="No document requests from customers yet."
          />
          <CategoryBars
            title="Properties by status"
            points={analytics.propertiesByStatus}
            statusHue={propertyStatusHue}
            emptyNote="No properties listed yet."
          />
        </AnalyticsSection>
      </div>
    </div>
    </>
  );
}


