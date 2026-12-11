'use client';
import { TransferMenu } from '@/components/TransferMenu';
import { AvailableLotsView } from '../AvailableLotsView';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { DashboardEmptyState } from '../ui/dashboard-empty-state';
import { MessageSquare, Calendar, CheckCircle, Clock, User as UserIcon, Mail, Building2, Trash2, AlertTriangle, Filter, Grid3x3, Map, Search, Users, SearchX, CalendarClock, LandPlot } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { ExpandableList } from '../ExpandableList';
import { ConfirmDestructive } from '../ConfirmDestructive';
import { PropertyStatus } from '../PropertyStatus';
import { DomainStatus } from '../DomainStatus';
import { HistoryPanel } from '../HistoryPanel';
import { PageHeader } from '../PageHeader';
import { formatDate } from '@/lib/dateFormat';
import { dismissInquiryForStaff } from '@/lib/inquiries';
import { dismissAppointmentForStaff } from '@/lib/appointments';
import { newestFirst } from '@/lib/newestFirst';
import { timeToResolution } from '@/lib/timeToResolution';
import { RecordDates } from '../RecordDates';
import { PropertySummary } from '../PropertySummary';
import { JoinedDate } from '../JoinedDate';
import { subscribeAllAppointments, updateAppointmentStatus, deleteAppointment, formatAppointmentTime, isAwaitingOverdueConfirmation, type AppointmentRecord } from '@/lib/appointments';
import { subscribeInquiries, sendInquiryResponse, inquiryResponseFeedback, REPLY_KEEPS_OPEN, type InquiryRecord } from '@/lib/inquiries';
import { ReplyThread, useThreadState } from '@/components/ReplyThread';
import { canReply } from '@/lib/replyThreads';
import { subscribeProperties, type PropertyRecord } from '@/lib/properties';
import { PropertyCard } from '@/components/PropertyCard';
import { PropertyMapView } from '@/components/PropertyMapView';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebaseClient';
import { PROPERTY_TYPES } from '@/lib/propertyTypes';
import { AnalyticsSection, CategoryBars, TrendLine } from '@/components/DashboardCharts';
import { countBy, monthlyTrend, STATUS_ORDER } from '@/lib/dashboardAnalytics';
import { propertyStatusHue } from '@/lib/statusColors';
import { useGuardedWrite } from '@/lib/useGuardedWrite';
import { appointmentDayReached } from '@/lib/appointmentTime';
import { brokerAppointmentsToday, customerPropertyRows } from '@/lib/brokerViews';
import { ContactOriginNote } from '@/components/ContactOriginNote';
import { formatCurrency } from '@/lib/currency';

interface BrokerDashboardProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

export function BrokerDashboard({ currentPage, onNavigate }: BrokerDashboardProps) {
  // Q69: one in-flight slot for this surface -- disables the row's buttons, suppresses a
  // double-click, and rolls the optimistic update back with a toast when the write fails.
  const { isPending, guard } = useGuardedWrite();
  const [selectedInquiry, setSelectedInquiry] = useState<InquiryRecord | null>(null);
  // Team QA 2026-10-25: replies take turns; after a staff reply the customer answers first.
  const staffMustWait = !canReply('inquiries', 'staff', useThreadState('inquiries', selectedInquiry?.id).nextReplyBy);
  const [responseText, setResponseText] = useState('');
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [clients, setClients] = useState<{ id: string; name: string; email: string; archived?: boolean; createdAt?: unknown; joinDate?: unknown }[]>([]);
  // True until the first snapshot of every streamed list has arrived.
  const [isLoading, setIsLoading] = useState(true);
  // ONE dashboard-wide search (not the Properties tab's own search/filter, which stays separate --
  // that one browses the whole catalog, this one previews four different collections at once).
  // `dashboardSearchFilter` narrows which of the four cards the query applies to, and doubles as a
  // section-focus toggle: picking one collapses the grid down to just that card. Empty query keeps
  // each card's small preview cap; a real query searches the full underlying list instead of just
  // the capped slice, since a preview cap and "let them find it" are different jobs.
  const [dashboardSearch, setDashboardSearch] = useState('');
  const [dashboardSearchFilter, setDashboardSearchFilter] = useState<
    'all' | 'inquiries' | 'appointments' | 'clients' | 'properties'
  >('all');
  // Properties tab (3c) -- a separate search/filter from the dashboard card above; that one
  // narrows a 5-item preview, this one browses the whole catalog, so the two are unrelated state.
  const [propertiesTabSearch, setPropertiesTabSearch] = useState('');
  const [propertiesTabType, setPropertiesTabType] = useState('all');
  const [propertiesTabStatus, setPropertiesTabStatus] = useState('all');
  const [propertiesTabView, setPropertiesTabView] = useState<'grid' | 'map' | 'lots'>('grid');
  const inquiriesRef = useRef<HTMLDivElement | null>(null);
  const pendingRef = useRef<HTMLDivElement | null>(null);
  const clientsRef = useRef<HTMLDivElement | null>(null);
  const propertiesRef = useRef<HTMLDivElement | null>(null);
  // Newest request on top (Bench, post-defense 2026-11-09: "newest created on top", which replaced
  // B43's overdue-first order). Overdue ones are still called out by `overdueBrokerAppointments`.
  const brokerAppointments = useMemo(
    () => newestFirst(appointments.filter((a) => (a.department ?? 'broker') === 'broker')),
    [appointments]
  );
  const overdueBrokerAppointments = brokerAppointments.filter((a) => isAwaitingOverdueConfirmation(a));
  // Broker sees inquiries with department='broker' OR no department (backward compat with existing docs)
  const brokerInquiries = useMemo(
    () => inquiries.filter((i) => !i.department || i.department === 'broker'),
    [inquiries]
  );

  // Live queue vs history, the same split the accountant surface uses. `dismissedByStaff` drops a
  // record from BOTH: it is the flag the history panel's Remove sets, and it is a HIDE, not a
  // delete -- the customer keeps their copy. Both lists are fed by live listeners, so a removal
  // round-trips back through the snapshot and needs no local patching.
  const visibleBrokerInquiries = brokerInquiries.filter((i) => !i.dismissedByStaff);
  const liveBrokerInquiries = visibleBrokerInquiries.filter((i) => i.status !== 'Resolved');
  const historyBrokerInquiries = visibleBrokerInquiries.filter((i) => i.status === 'Resolved');

  const visibleBrokerAppointments = brokerAppointments.filter((a) => !a.dismissedByStaff);
  const liveBrokerAppointments = visibleBrokerAppointments.filter(
    (a) => a.status !== 'Completed' && a.status !== 'Cancelled'
  );
  const historyBrokerAppointments = visibleBrokerAppointments.filter(
    (a) => a.status === 'Completed' || a.status === 'Cancelled'
  );
  const availableProperties = useMemo(
    () => properties.filter((p) => p.status === 'Available'),
    [properties]
  );
  const filteredDashboardInquiries = useMemo(() => {
    const q = dashboardSearch.trim().toLowerCase();
    if (!q) return brokerInquiries.slice(0, 3);
    return brokerInquiries.filter(
      (inquiry) =>
        inquiry.clientName.toLowerCase().includes(q) ||
        inquiry.propertyName.toLowerCase().includes(q)
    );
  }, [brokerInquiries, dashboardSearch]);
  const pendingBrokerAppointments = useMemo(
    () => brokerAppointments.filter((a) => a.status === 'Pending'),
    [brokerAppointments]
  );
  const filteredPendingAppointments = useMemo(() => {
    const q = dashboardSearch.trim().toLowerCase();
    if (!q) return pendingBrokerAppointments.slice(0, 3);
    return pendingBrokerAppointments.filter(
      (appointment) =>
        appointment.clientName.toLowerCase().includes(q) ||
        appointment.propertyName.toLowerCase().includes(q)
    );
  }, [pendingBrokerAppointments, dashboardSearch]);
  const filteredDashboardClients = useMemo(() => {
    const q = dashboardSearch.trim().toLowerCase();
    // QA #5: the whole list; the card shows four and expands in place (ExpandableList).
    // An archived account is not an active client; a typed search still finds it.
    if (!q) return clients.filter((client) => !client.archived);
    return clients.filter(
      (client) =>
        client.name.toLowerCase().includes(q) || client.email.toLowerCase().includes(q)
    );
  }, [clients, dashboardSearch]);
  const filteredDashboardProperties = useMemo(() => {
    const q = dashboardSearch.trim().toLowerCase();
    if (!q) return properties;
    return properties.filter(
      (property) =>
        property.name.toLowerCase().includes(q) || property.location.toLowerCase().includes(q)
    );
  }, [properties, dashboardSearch]);
  // Same filter shape as the public PropertiesPage.tsx (name/location/type/description/features
  // search + type/status filters) -- reused rather than re-derived, since brokers browsing the
  // catalog want the same search behavior customers already get.
  const filteredPropertiesTab = useMemo(() => {
    const term = propertiesTabSearch.trim().toLowerCase();
    return properties.filter((property) => {
      const matchesSearch =
        !term ||
        property.name.toLowerCase().includes(term) ||
        property.location.toLowerCase().includes(term) ||
        property.type.toLowerCase().includes(term) ||
        (property.description ?? '').toLowerCase().includes(term) ||
        (property.features ?? []).some((f) => f.toLowerCase().includes(term));
      const matchesType = propertiesTabType === 'all' || property.type === propertiesTabType;
      const matchesStatus = propertiesTabStatus === 'all' || property.status === propertiesTabStatus;
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [properties, propertiesTabSearch, propertiesTabType, propertiesTabStatus]);
  const todaysAppointments = useMemo(() => brokerAppointmentsToday(appointments), [appointments]);
  // §7.3: one customer's properties, opened from the Active Customers list.
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const selectedClientProperties = useMemo(
    () => (selectedClientId ? customerPropertyRows(selectedClientId, appointments, inquiries, properties) : []),
    [selectedClientId, appointments, inquiries, properties]
  );
  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    if (ref.current) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Team QA 2026-10-27 (QC-7): live, not loaded once. A booking made through Philip, a new inquiry
  // or a customer's reply reaches the broker without a refresh, as on the Director's dashboard.
  useEffect(() => {
    const pending = new Set(['inquiries', 'appointments', 'properties']);
    const loaded = (part: string) => {
      pending.delete(part);
      if (pending.size === 0) setIsLoading(false);
    };
    const failed = (part: string) => (error: unknown) => {
      console.error(`Failed to subscribe broker ${part}`, error);
      loaded(part);
    };
    const unsubs = [
      subscribeInquiries((inq) => {
        setInquiries(newestFirst(inq));
        loaded('inquiries');
      }, failed('inquiries')),
      subscribeAllAppointments((appts) => {
        setAppointments(newestFirst(appts));
        loaded('appointments');
      }, failed('appointments')),
      subscribeProperties((props) => {
        setProperties(props);
        loaded('properties');
      }, failed('properties')),
    ];
    return () => unsubs.forEach((unsub) => unsub());
  }, []);

  useEffect(() => {
    // Clients only, from Firestore itself; the role check below stays as a second guard.
    const unsub = onSnapshot(
      query(collection(db, 'users'), where('role', '==', 'client')),
      (snap) => {
        const list: { id: string; name: string; email: string; archived?: boolean; createdAt?: unknown; joinDate?: unknown }[] = [];
        snap.forEach((d) => {
          const data = d.data({ serverTimestamps: 'estimate' }) as { role?: string; name?: string; email?: string; archived?: boolean; isDemo?: boolean; createdAt?: unknown; joinDate?: unknown };
          if (data.role !== 'client') return;
          list.push({
            id: d.id,
            name: data.name ?? 'Customer',
            email: data.email ?? '',
            archived: data.archived ?? false,
            createdAt: data.createdAt,
            joinDate: data.joinDate,
          });
        });
        setClients(newestFirst(list));
      },
      (error) => {
        console.error('Failed to subscribe customers', error);
        setClients([]);
      }
    );
    return () => unsub();
  }, []);

  /**
   * A broker's dashboard is about the PIPELINE -- what has come in and what is booked. Derived
   * from records already streamed; no extra listener.
   */
  const analytics = useMemo(() => {
    // The broker's own department, the same scope as the tiles and list pages: charting every
    // department's records made the charts disagree with the pages beside them (QA 2026-10-13).
    // A record the broker removed from a list still counts here: it happened.
    const ownInquiries = inquiries.filter((i) => !i.department || i.department === 'broker');
    const ownAppointments = appointments.filter((a) => (a.department ?? 'broker') === 'broker');
    return {
      inquiriesByStatus: countBy(ownInquiries, (i) => i.status, { order: STATUS_ORDER.inquiry }),
      appointmentsByStatus: countBy(ownAppointments, (a) => a.status, {
        order: STATUS_ORDER.appointment,
      }),
      propertiesByStatus: countBy(properties, (p) => p.status, { order: STATUS_ORDER.property }),
      inquiriesTrend: monthlyTrend(ownInquiries, (i) => i.createdAt ?? i.date),
      appointmentsTrend: monthlyTrend(ownAppointments, (a) => a.createdAt ?? a.date),
    };
  }, [inquiries, appointments, properties]);

  if (currentPage === 'inquiries') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Broker"
          title="Inquiries"
          description="Customer questions routed to the broker desk; resolved ones move to the history below."
        />
        {isLoading ? <p className="mb-4 text-sm text-muted-foreground">Syncing the latest broker inquiries...</p> : null}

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
                  placeholder="Thank you for your inquiry. Here are the next steps."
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

        <div className="space-y-4">
          {!isLoading && brokerInquiries.length === 0 ? (
            <DashboardEmptyState
              title="No inquiries yet"
              description="New customer questions will appear here as soon as they are submitted."
              icon={MessageSquare}
            />
          ) : null}
          {liveBrokerInquiries.map((inquiry) => (
            <Card key={inquiry.id}>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{inquiry.clientName}</h2>
                      <DomainStatus domain="inquiry" status={inquiry.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                      <Mail className="h-4 w-4 mr-1" />
                      <span>{inquiry.clientEmail}</span>
                    </div>
                    <p className="text-muted-foreground">Property: {inquiry.propertyName}</p>
                    <p className="text-muted-foreground text-sm">{inquiry.message}</p>
                    <RecordDates record={inquiry} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setSelectedInquiry(inquiry)}>
                      Respond
                    </Button>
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
                    <TransferMenu kind="inquiry" record={inquiry} />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <HistoryPanel
          title="Resolved inquiries"
          description="Answered and closed. Removing one clears it from this list only -- the customer keeps their copy."
          items={historyBrokerInquiries}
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

  if (currentPage === 'appointment-requests') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Broker"
          title="Appointment Requests"
          description="Bookings routed to the broker desk, overdue requests first; completed and cancelled ones move to Past appointments."
        />
        {isLoading ? <p className="mb-4 text-sm text-muted-foreground">Syncing the latest broker appointments...</p> : null}

        <div className="space-y-4">
          {!isLoading && liveBrokerAppointments.length === 0 ? (
            <DashboardEmptyState
              title="No broker appointments yet"
              description="Pending and confirmed broker consultations will appear here automatically."
              icon={Calendar}
            />
          ) : null}
          {liveBrokerAppointments.map((appointment) => (
            <Card key={appointment.id}>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{appointment.clientName}</h2>
                      <DomainStatus domain="appointment" status={appointment.status} />
                      {isAwaitingOverdueConfirmation(appointment) && (
                        <Badge variant="destructive" className="gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          Overdue
                        </Badge>
                      )}
                    </div>
                    {isAwaitingOverdueConfirmation(appointment) && (
                      <p className="text-destructive">
                        This date has already passed and the request is still awaiting your
                        response. Confirm or decline it so the customer is not left waiting.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                      <Mail className="h-4 w-4 mr-1" />
                      <span>{appointment.clientEmail}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                      <Calendar className="h-4 w-4 mr-1" />
                      <span><span className="figure">{formatDate(appointment.date)}</span> at {formatAppointmentTime(appointment.time)}</span>
                      <Clock className="h-4 w-4 ml-4 mr-1" />
                      <span>{appointment.type}</span>
                    </div>
                    <p className="text-muted-foreground">Property: {appointment.propertyName}</p>
                    {appointment.notes?.trim() ? (
                      <div className="border-l-2 border-border bg-muted/40 px-3 py-2">
                        <p className="text-xs font-medium text-muted-foreground">Customer notes</p>
                        <p className="whitespace-pre-wrap break-words text-sm text-foreground">{appointment.notes}</p>
                      </div>
                    ) : null}
                    {appointment.contact?.trim() ? (
                      <p className="break-words text-sm text-muted-foreground">
                        Contact preference: {appointment.contact}
                      </p>
                    ) : null}
                    {/* Team QA 2026-10-25: reply back and forth with the customer, one turn at a time. */}
                    <ReplyThread kind="appointments" record={appointment} viewer="staff" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {appointment.status === 'Pending' && (
                      <>
                        <Button
                          size="sm"
                          disabled={isPending(appointment.id)}
                          onClick={() =>
                            guard(appointment.id, {
                              optimistic: () =>
                                setAppointments((prev) =>
                                  prev.map((a) => (a.id === appointment.id ? { ...a, status: 'Confirmed', responseNote: 'Confirmed by broker' } : a))
                                ),
                              rollback: () =>
                                setAppointments((prev) =>
                                  prev.map((a) => (a.id === appointment.id ? { ...a, status: appointment.status, responseNote: appointment.responseNote } : a))
                                ),
                              write: async () => {
                                if (appointment.persisted === false) return;
                                await updateAppointmentStatus(appointment.id, 'Confirmed', 'Confirmed by broker', { notifyUid: appointment.userId, propertyName: appointment.propertyName, date: appointment.date });
                              },
                              errorMessage: 'Could not confirm that appointment. Please try again.',
                            })
                          }
                        >
                          <CheckCircle className="h-4 w-4 mr-1" />
                          Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isPending(appointment.id)}
                          onClick={() =>
                            guard(appointment.id, {
                              optimistic: () =>
                                setAppointments((prev) =>
                                  prev.map((a) => (a.id === appointment.id ? { ...a, status: 'Cancelled', responseNote: 'Declined by broker' } : a))
                                ),
                              rollback: () =>
                                setAppointments((prev) =>
                                  prev.map((a) => (a.id === appointment.id ? { ...a, status: appointment.status, responseNote: appointment.responseNote } : a))
                                ),
                              write: async () => {
                                if (appointment.persisted === false) return;
                                await updateAppointmentStatus(appointment.id, 'Cancelled', 'Declined by broker', { notifyUid: appointment.userId, propertyName: appointment.propertyName, date: appointment.date });
                              },
                              errorMessage: 'Could not decline that appointment. Please try again.',
                            })
                          }
                        >
                          Decline
                        </Button>
                        <TransferMenu kind="appointment" record={appointment} />
                      </>
                    )}
                    {appointment.status === 'Confirmed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending(appointment.id) || !appointmentDayReached(appointment.date)}
                        title={appointmentDayReached(appointment.date) ? undefined : "Available from the appointment day"}
                        onClick={() =>
                          guard(appointment.id, {
                            optimistic: () =>
                              setAppointments((prev) =>
                                prev.map((a) => (a.id === appointment.id ? { ...a, status: 'Completed', responseNote: 'Completed' } : a))
                              ),
                            rollback: () =>
                              setAppointments((prev) =>
                                prev.map((a) => (a.id === appointment.id ? { ...a, status: appointment.status, responseNote: appointment.responseNote } : a))
                              ),
                            write: async () => {
                              if (appointment.persisted === false) return;
                              await updateAppointmentStatus(appointment.id, 'Completed', 'Completed', { notifyUid: appointment.userId, propertyName: appointment.propertyName, date: appointment.date });
                            },
                            errorMessage: 'Could not update that appointment. Please try again.',
                          })
                        }
                      >
                        Mark Complete
                      </Button>
                    )}
                    <ConfirmDestructive
                      title="Delete this appointment?"
                      description={
                        <>
                          This permanently removes {appointment.clientName}&apos;s booking on <span className="figure">{formatDate(appointment.date)}</span>, for
                          everyone. It cannot be undone. To clear it from your own list instead, mark it complete or
                          cancelled and remove it from Past appointments.
                        </>
                      }
                      confirmLabel="Delete appointment"
                      trigger={
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Delete appointment for ${appointment.clientName}`}
                          disabled={isPending(appointment.id)}
                        >
                          <Trash2 className="h-4 w-4 mr-1" />
                          Delete
                        </Button>
                      }
                      onConfirm={() => {
                        const previous = appointments;
                        void guard(appointment.id, {
                          optimistic: () => setAppointments((prev) => prev.filter((a) => a.id !== appointment.id)),
                          rollback: () => setAppointments(previous),
                          write: async () => {
                            if (appointment.persisted === false) return;
                            await deleteAppointment(appointment.id);
                          },
                          errorMessage: 'Could not delete that appointment. Please try again.',
                        });
                      }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <HistoryPanel
          title="Past appointments"
          description="Completed and cancelled viewings. Removing one clears it from this list only."
          items={historyBrokerAppointments}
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
                <span className="figure">{formatDate(a.date)}</span> — {a.type}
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

  if (currentPage === 'properties') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Broker"
          title="Properties"
          description="Browse the full catalog to support your customers."
        />
        <PropertySummary properties={properties} />

        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, location, or type"
              value={propertiesTabSearch}
              onChange={(e) => setPropertiesTabSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <Select value={propertiesTabType} onValueChange={setPropertiesTabType}>
            <SelectTrigger aria-label="Property type" className="w-full sm:w-56 lg:w-48">
              <SelectValue placeholder="Select property type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {/* Driven by the same list the accountant's create form offers, so a buyer can always
                  filter for a type staff can actually enter. `src/__tests__/propertyTypes.test.ts`
                  fails if these drift apart again — they already had, which is how "House" became
                  filterable but unenterable and "Condominium" enterable but wrong for this estate. */}
              {PROPERTY_TYPES.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={propertiesTabStatus} onValueChange={setPropertiesTabStatus}>
            <SelectTrigger aria-label="Availability" className="w-full sm:w-56 lg:w-48">
              <SelectValue placeholder="Select availability" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="Available">Available</SelectItem>
              <SelectItem value="Reserved">Reserved</SelectItem>
              <SelectItem value="Sold">Sold</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="mb-6 flex flex-wrap gap-2">
          <Button
            variant={propertiesTabView === 'grid' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setPropertiesTabView('grid')}
            className={propertiesTabView === 'grid' ? 'bg-primary hover:bg-primary/85' : ''}
          >
            <Grid3x3 className="h-4 w-4 mr-2" />
            Grid View
          </Button>
          <Button
            variant={propertiesTabView === 'map' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setPropertiesTabView('map')}
            className={propertiesTabView === 'map' ? 'bg-primary hover:bg-primary/85' : ''}
          >
            <Map className="h-4 w-4 mr-2" />
            Map View
          </Button>
          {/* QG-16: the tiles count lots too, and a lot is not in the listings below. */}
          <Button
            variant={propertiesTabView === 'lots' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setPropertiesTabView('lots')}
            className={propertiesTabView === 'lots' ? 'bg-primary hover:bg-primary/85' : ''}
          >
            <LandPlot className="h-4 w-4 mr-2" />
            Lots
          </Button>
        </div>

        {propertiesTabView !== 'lots' ? (
          <p className="mb-6 text-muted-foreground">
            {isLoading
              ? 'Loading properties...'
              : `Showing ${filteredPropertiesTab.length} of ${properties.length} properties`}
          </p>
        ) : null}

        {propertiesTabView === 'lots' ? (
          <AvailableLotsView listings={properties} onOpenListing={(propertyId) => onNavigate(`property/${propertyId}`)} />
        ) : filteredPropertiesTab.length > 0 ? (
          propertiesTabView === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredPropertiesTab.map((property) => (
                <PropertyCard
                  key={property.id}
                  property={property}
                  showActions={false}
                  showPrice={false}
                  onViewDetails={(p) => onNavigate(`property/${p.id}`)}
                />
              ))}
            </div>
          ) : (
            <PropertyMapView properties={filteredPropertiesTab} onPropertySelect={(p) => onNavigate(`property/${p.id}`)} />
          )
        ) : (
          <div className="text-center py-12">
            <Filter className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-semibold mb-2">No properties found</h3>
            <p className="text-muted-foreground">Try adjusting your search criteria or filters</p>
          </div>
        )}
      </div>
    );
  }

  // Default dashboard view
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        eyebrow="Broker"
        title="Broker Dashboard"
        description="Your inquiry and appointment pipeline, customers and property availability at a glance."
      />

      {/* Mock defense 2026-10-21 (M20, M21): the scope's §7.3 order -- new inquiries, pending
          appointments, active customers, recent inquiries, today's appointments, property
          information -- with the summary tiles first and the graphs last. */}
      {isLoading ? <p className="text-sm text-muted-foreground mb-4">Loading latest data...</p> : null}
      <div className="mb-10 stat-strip grid grid-cols-1 rounded-surface border border-border bg-card sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setDashboardSearchFilter('inquiries');
            scrollToSection(inquiriesRef);
          }}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">New Inquiries</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{brokerInquiries.filter(i => i.status === 'New').length}</p>
            <p className="text-xs text-muted-foreground">Require immediate attention</p>
          </div>
          <MessageSquare className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => {
            setDashboardSearchFilter('appointments');
            scrollToSection(pendingRef);
          }}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Pending Appointments</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{brokerAppointments.filter(a => a.status === 'Pending').length}</p>
            {overdueBrokerAppointments.length > 0 ? (
              <p className="text-xs text-destructive">{overdueBrokerAppointments.length} overdue</p>
            ) : (
              <p className="text-xs text-muted-foreground">Awaiting confirmation</p>
            )}
          </div>
          <Calendar className="h-5 w-5 shrink-0 text-muted-foreground" />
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
            <p className="mt-1 text-2xl font-semibold text-foreground">{clients.filter((client) => !client.archived).length}</p>
            <p className="text-xs text-muted-foreground">Currently engaged prospects</p>
          </div>
          <UserIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <button
          type="button"
          onClick={() => {
            setDashboardSearchFilter('properties');
            scrollToSection(propertiesRef);
          }}
          className="flex items-center justify-between gap-3 px-6 py-5 text-left transition hover:bg-accent"
        >
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Available Units</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{availableProperties.length}</p>
            <p className="text-xs text-muted-foreground">Listed as available</p>
          </div>
          <Building2 className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      </div>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={dashboardSearch}
            onChange={(e) => setDashboardSearch(e.target.value)}
            placeholder="Search inquiries, appointments, customers, or properties"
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
            <SelectItem value="inquiries">Inquiries only</SelectItem>
            <SelectItem value="appointments">Appointments only</SelectItem>
            <SelectItem value="clients">Customers only</SelectItem>
            <SelectItem value="properties">Properties only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className={dashboardSearchFilter === 'all' ? 'grid grid-cols-1 lg:grid-cols-2 gap-8 lg:[&>*:last-child:nth-child(odd)]:col-span-2 [&>div>[data-slot=card]]:h-full' : 'grid grid-cols-1 gap-8'}>
        {(dashboardSearchFilter === 'all' || dashboardSearchFilter === 'appointments') && (
          <div ref={pendingRef} className="scroll-mt-24">
            <Card>
              <CardHeader>
                <CardTitle>Pending Appointments</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {filteredPendingAppointments.map((appointment) => (
                    <div key={appointment.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{appointment.clientName}</p>
                        {/* Team QA 2026-10-25: the date, not only the time. */}
                        <p className="text-sm text-muted-foreground"><span className="figure">{formatDate(appointment.date)}</span> at {formatAppointmentTime(appointment.time)} - {appointment.propertyName}</p>
                      </div>
                      <DomainStatus domain="appointment" status="Pending" />
                    </div>
                  ))}
                  {pendingBrokerAppointments.length === 0 ? (
                    <EmptyState compact icon={CalendarClock} title="No pending appointments." />
                  ) : filteredPendingAppointments.length === 0 ? (
                    <EmptyState compact icon={SearchX} title="No pending appointments match your search." />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {(dashboardSearchFilter === 'all' || dashboardSearchFilter === 'clients') && (
          <div ref={clientsRef} className="scroll-mt-24">
            <Card>
              <CardHeader>
                <CardTitle>Active Customers</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {/* QA #5: four rows, then "Show all (N)" in place; a typed search shows every match. */}
                  <ExpandableList
                    items={filteredDashboardClients}
                    label="clients"
                    showAll={dashboardSearch.trim() !== ''}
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
                          <Button
                            size="sm"
                            variant={selectedClientId === client.id ? 'default' : 'outline'}
                            aria-expanded={selectedClientId === client.id}
                            onClick={() => setSelectedClientId(selectedClientId === client.id ? null : client.id)}
                          >
                            Properties
                          </Button>
                        </div>
                      </div>
                    )}
                  />
                  {selectedClientId ? (
                    <div className="border-t pt-3">
                      <p className="mb-2 font-medium">
                        Properties for {clients.find((client) => client.id === selectedClientId)?.name ?? 'this customer'}
                      </p>
                      {selectedClientProperties.length === 0 ? (
                        <EmptyState
                          compact
                          icon={Building2}
                          title="No listed property linked yet."
                          hint="Properties appear once this customer books an appointment or sends an inquiry about one."
                        />
                      ) : (
                        <ul className="space-y-3">
                          {selectedClientProperties.map(({ property, links }) => (
                            <li key={property.id} className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <p className="font-medium">{property.name}</p>
                                <p className="text-sm text-muted-foreground">
                                  {property.type} · {property.location}
                                  {property.floorArea !== undefined ? (
                                    <> · <span className="figure">{property.floorArea}</span> sqm floor</>
                                  ) : null}
                                  {property.lotArea !== undefined ? (
                                    <> · <span className="figure">{property.lotArea}</span> sqm lot</>
                                  ) : null}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {links.map((kind) => (kind === 'appointment' ? 'Booked an appointment' : 'Sent an inquiry')).join(' · ')}
                                </p>
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-1">
                                <p className="figure text-right font-medium">{formatCurrency(property.price)}</p>
                                <PropertyStatus status={property.status} />
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                  {clients.length === 0 ? (
                    <EmptyState compact icon={Users} title="No customers found." />
                  ) : filteredDashboardClients.length === 0 ? (
                    <EmptyState compact icon={SearchX} title="No customers match your search." />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {(dashboardSearchFilter === 'all' || dashboardSearchFilter === 'inquiries') && (
          <div ref={inquiriesRef} className="scroll-mt-24">
            <Card>
              <CardHeader>
                <CardTitle>Recent Inquiries</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {filteredDashboardInquiries.map((inquiry) => (
                    <div key={inquiry.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{inquiry.clientName}</p>
                        <p className="text-sm text-muted-foreground">{inquiry.propertyName}</p>
                        {timeToResolution(inquiry) ? <p className="text-xs text-muted-foreground figure">{timeToResolution(inquiry)}</p> : null}
                      </div>
                      <DomainStatus domain="inquiry" status={inquiry.status} />
                    </div>
                  ))}
                  {brokerInquiries.length === 0 ? (
                    <EmptyState compact icon={MessageSquare} title="No inquiries yet." />
                  ) : filteredDashboardInquiries.length === 0 ? (
                    <EmptyState compact icon={SearchX} title="No inquiries match your search." />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {(dashboardSearchFilter === 'all' || dashboardSearchFilter === 'appointments') && (
          <Card>
            <CardHeader>
              <CardTitle>Today&apos;s Appointments</CardTitle>
            </CardHeader>
            <CardContent>
              {todaysAppointments.length === 0 ? (
                <EmptyState compact icon={CalendarClock} title="No appointments scheduled for today." />
              ) : (
                <ul className="space-y-3">
                  {todaysAppointments.map((appointment) => (
                    <li key={appointment.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-medium">
                          <span className="figure">{formatAppointmentTime(appointment.time)}</span> · {appointment.clientName}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {appointment.propertyName || 'No property selected'} · {appointment.type}
                        </p>
                      </div>
                      <DomainStatus domain="appointment" status={appointment.status} className="shrink-0" />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        {(dashboardSearchFilter === 'all' || dashboardSearchFilter === 'properties') && (
          <div ref={propertiesRef} className="scroll-mt-24">
            <Card>
              <CardHeader className="flex items-center justify-between flex-row">
                <CardTitle>Property Information</CardTitle>
                <Building2 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <ExpandableList
                    items={filteredDashboardProperties}
                    label="properties"
                    showAll={dashboardSearch.trim() !== ''}
                    className="space-y-3"
                    renderItem={(property) => (
                      <div key={property.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium">{property.name}</p>
                          <p className="text-sm text-muted-foreground">{property.location}</p>
                        </div>
                        <PropertyStatus status={property.status} />
                      </div>
                    )}
                  />
                  {properties.length === 0 ? (
                    <EmptyState compact icon={Building2} title="No properties found in the database." />
                  ) : filteredDashboardProperties.length === 0 ? (
                    <EmptyState compact icon={SearchX} title="No properties match your search." />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <div className="mt-10 space-y-4">
        <h2 className="font-display text-xl font-semibold text-foreground">Analytics</h2>
        <AnalyticsSection>
          <CategoryBars
            title="Inquiries by status"
            points={analytics.inquiriesByStatus}
            emptyNote="No inquiries assigned to you yet."
          />
          <CategoryBars
            title="Appointments by status"
            points={analytics.appointmentsByStatus}
            emptyNote="No appointments booked yet."
          />
          <TrendLine title="Inquiries per month" points={analytics.inquiriesTrend} />
          <TrendLine title="Appointments per month" points={analytics.appointmentsTrend} />
          <CategoryBars
            title="Properties by status"
            points={analytics.propertiesByStatus}
            statusHue={propertyStatusHue}
            emptyNote="No properties listed yet."
          />
        </AnalyticsSection>
      </div>
    </div>
  );
}

