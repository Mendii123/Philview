'use client';
import { CharCount } from '@/components/CharCount';
import { TransferMenu } from '@/components/TransferMenu';
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { DomainStatus } from '../DomainStatus';
import { Textarea } from '../ui/textarea';
import {
  Calendar,
  CalendarDays,
  MessageSquare,
  PartyPopper,
  Mail,
  CheckCircle,
  XCircle,
  Phone,
  ListTodo,
} from 'lucide-react';
import { subscribeInquiries, sendInquiryResponse, inquiryResponseFeedback, REPLY_KEEPS_OPEN, type InquiryRecord } from '@/lib/inquiries';
import { ReplyThread, useThreadState } from '@/components/ReplyThread';
import { canReply } from '@/lib/replyThreads';
import { EVENT_CATEGORY_SHORT } from '@/lib/eventCategory';
import { subscribeAllAppointments, updateAppointmentStatus, formatAppointmentTime, type AppointmentRecord } from '@/lib/appointments';
import { newestFirst } from '@/lib/newestFirst';
import { RecordDates } from '../RecordDates';
import { useGuardedWrite } from '@/lib/useGuardedWrite';
import { DashboardEmptyState } from '../ui/dashboard-empty-state';
import { PageHeader } from '../PageHeader';
import { formatDate, formatDateTime } from '@/lib/dateFormat';
import { MarketingCalendarPage } from './marketing/MarketingCalendarPage';
import { auth } from '@/lib/firebaseClient';
import { AnalyticsSection, CategoryBars, TrendLine } from '@/components/DashboardCharts';
import { countBy, monthlyTrend, STATUS_ORDER } from '@/lib/dashboardAnalytics';
import { appointmentDayReached } from '@/lib/appointmentTime';
import { subscribeToMarketingEvents, type MarketingEventRecord } from '@/lib/marketingEvents';
import {
  findAppointmentConflicts,
  mergeMarketingCalendarItems,
  ongoingMarketingEvents,
  teamEventRows,
  upcomingFollowUps,
  type CalendarItem,
} from '@/lib/marketingCalendar';
import { Notice } from '@/components/Notice';
import { ContactOriginNote } from '@/components/ContactOriginNote';
import { EmptyState } from '@/components/EmptyState';

interface MarketingCoordinatorDashboardProps {
  currentPage: string;
}

export function MarketingCoordinatorDashboard({ currentPage }: MarketingCoordinatorDashboardProps) {
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  // What the coordinator writes to the customer before confirming (QA 2026-10-18), per appointment.
  const [confirmNotes, setConfirmNotes] = useState<Record<string, string>>({});
  // Q69: one in-flight slot for every appointment write on this surface. Both handlers below
  // route through it, so a double-click cannot notify the customer twice.
  const { isPending, guard } = useGuardedWrite();
  const [selectedInquiry, setSelectedInquiry] = useState<InquiryRecord | null>(null);
  // Team QA 2026-10-25: replies take turns; after a staff reply the customer answers first.
  const staffMustWait = !canReply('inquiries', 'staff', useThreadState('inquiries', selectedInquiry?.id).nextReplyBy);
  const [responseText, setResponseText] = useState('');
  // True until the first snapshot of every streamed list has arrived.
  const [isLoading, setIsLoading] = useState(true);
  const marketingAppointments = appointments.filter((a) => (a.department ?? 'broker') === 'marketing');
  // Team QA 2026-10-27 (batch 5, QE-4, Bench: "all three to Appointments"): every customer booking
  // routed to marketing -- an event, a venue booking or a consultation -- lands on Appointments,
  // labelled with its category. The Events page lists the team's own calendar events instead.
  const appointmentRequests = marketingAppointments;
  // Marketing sees only venue/events inquiries
  const marketingInquiries = inquiries.filter((i) => i.department === 'marketing');

  // Team QA 2026-10-27 (QC-13): live, not loaded once, so a venue booking made through Philip or a
  // customer's reply reaches the coordinator without a refresh. Empty on failure, never sample records.
  useEffect(() => {
    const pending = new Set(['inquiries', 'appointments']);
    const loaded = (part: string) => {
      pending.delete(part);
      if (pending.size === 0) setIsLoading(false);
    };
    const unsubs = [
      subscribeInquiries(
        (inq) => {
          setInquiries(newestFirst(inq));
          loaded('inquiries');
        },
        (error) => {
          console.error('Failed to subscribe marketing inquiries', error);
          setInquiries([]);
          loaded('inquiries');
        },
      ),
      subscribeAllAppointments(
        (appts) => {
          setAppointments(newestFirst(appts));
          loaded('appointments');
        },
        (error) => {
          console.error('Failed to subscribe marketing appointments', error);
          setAppointments([]);
          loaded('appointments');
        },
      ),
    ];
    return () => unsubs.forEach((unsub) => unsub());
  }, []);

  const [marketingEvents, setMarketingEvents] = useState<MarketingEventRecord[]>([]);
  // Per appointment: what already holds that slot, shown until "Confirm anyway" or "Keep pending".
  const [conflictWarnings, setConflictWarnings] = useState<Record<string, CalendarItem[]>>({});

  useEffect(
    () =>
      subscribeToMarketingEvents(setMarketingEvents, (error) => {
        console.error('Failed to load marketing events', error);
        setMarketingEvents([]);
      }),
    []
  );

  const calendarItems = useMemo(
    () => mergeMarketingCalendarItems(appointments, marketingEvents),
    [appointments, marketingEvents]
  );
  const ongoingEvents = useMemo(() => ongoingMarketingEvents(marketingEvents), [marketingEvents]);
  // The Events page (QE-4): the team's own calendar entries of type Event, upcoming first.
  const teamEvents = useMemo(() => teamEventRows(marketingEvents), [marketingEvents]);
  const followUps = useMemo(() => upcomingFollowUps(marketingEvents), [marketingEvents]);

  /**
   * §7.5: confirm "based on availability". True when nothing holds the slot; otherwise the clash is
   * shown on the row and the coordinator decides -- advisory, never a silent block.
   */
  const clearToConfirm = (appt: AppointmentRecord) => {
    const conflicts = findAppointmentConflicts(appt, calendarItems);
    if (conflicts.length === 0) return true;
    setConflictWarnings((prev) => ({ ...prev, [appt.id]: conflicts }));
    return false;
  };
  const dismissConflict = (id: string) =>
    setConflictWarnings((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

  const renderConflict = (appt: AppointmentRecord, confirmAnyway: () => void) => {
    const conflicts = conflictWarnings[appt.id];
    if (!conflicts) return null;
    return (
      <Notice tone="warning" title="This time is already booked">
        <ul className="mb-2 space-y-1">
          {conflicts.map((item) => (
            <li key={item.id}>
              {item.title} · <span className="figure">{formatDateTime(item.start)}</span> ({item.status})
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={isPending(appt.id)}
            onClick={() => {
              dismissConflict(appt.id);
              confirmAnyway();
            }}
          >
            Confirm anyway
          </Button>
          <Button size="sm" variant="outline" onClick={() => dismissConflict(appt.id)}>
            Keep pending
          </Button>
        </div>
      </Notice>
    );
  };

  const metrics = useMemo(() => {
    const pendingInquiries = marketingInquiries.filter((i) => i.status === 'New').length;
    const pendingAppointments = appointmentRequests.filter((a) => a.status === 'Pending').length;
    const confirmedAppointments = marketingAppointments.filter((a) => a.status === 'Confirmed').length;
    const upcomingEvents = teamEvents.filter((e) => e.upcoming).length;
    return { pendingInquiries, pendingAppointments, confirmedAppointments, upcomingEvents };
  }, [marketingInquiries, marketingAppointments, appointmentRequests, teamEvents]);

  // The same rows the Confirmed tile counts, newest request first (Bench, post-defense 2026-11-09).
  const confirmedRequests = useMemo(
    () => newestFirst(marketingAppointments.filter((a) => a.status === 'Confirmed')),
    [marketingAppointments]
  );

  const confirmAppointment = (appt: AppointmentRecord) => {
    // Shown to the customer as the response; the old fixed text when nothing is written.
    const note = confirmNotes[appt.id]?.trim() || 'Confirmed by marketing';
    return guard(appt.id, {
      optimistic: () =>
        setAppointments((prev) =>
          prev.map((a) => (a.id === appt.id ? { ...a, status: 'Confirmed', responseNote: note } : a))
        ),
      rollback: () =>
        setAppointments((prev) =>
          prev.map((a) => (a.id === appt.id ? { ...a, status: appt.status, responseNote: appt.responseNote } : a))
        ),
      write: async () => {
        if (appt.persisted === false) return;
        await updateAppointmentStatus(appt.id, 'Confirmed', note, { notifyUid: appt.userId, propertyName: appt.propertyName, date: appt.date });
      },
      errorMessage: 'Could not confirm that appointment. Please try again.',
    });
  };

  // Decline and Mark Complete moved here with the event and venue bookings (QE-4); same write as Confirm.
  const changeStatus = (appt: AppointmentRecord, status: AppointmentRecord['status'], note: string) =>
    guard(appt.id, {
      optimistic: () =>
        setAppointments((prev) =>
          prev.map((a) => (a.id === appt.id ? { ...a, status, responseNote: note } : a))
        ),
      rollback: () =>
        setAppointments((prev) =>
          prev.map((a) => (a.id === appt.id ? { ...a, status: appt.status, responseNote: appt.responseNote } : a))
        ),
      write: async () => {
        if (appt.persisted === false) return;
        await updateAppointmentStatus(appt.id, status, note, { notifyUid: appt.userId, propertyName: appt.propertyName, date: appt.date });
      },
      errorMessage: 'Could not update that appointment. Please try again.',
    });

  /**
   * Marketing's surface is DEMAND and SCHEDULING -- what is coming in, and what is booked. Derived
   * from the records already streamed here; no extra listener.
   */
  const analytics = useMemo(() => {
    // The department's own records, the same ones the tiles and list pages show: charting every
    // department's put 17 inquiries on a dashboard whose Inquiries page lists 2 (QA 2026-10-13).
    const ownInquiries = inquiries.filter((i) => i.department === 'marketing');
    const ownAppointments = appointments.filter((a) => (a.department ?? 'broker') === 'marketing');
    return {
      inquiriesByStatus: countBy(ownInquiries, (i) => i.status, { order: STATUS_ORDER.inquiry }),
      appointmentsByStatus: countBy(ownAppointments, (a) => a.status, {
        order: STATUS_ORDER.appointment,
      }),
      inquiriesTrend: monthlyTrend(ownInquiries, (i) => i.createdAt ?? i.date),
      appointmentsTrend: monthlyTrend(ownAppointments, (a) => a.createdAt ?? a.date),
    };
  }, [inquiries, appointments]);

  if (currentPage === 'inquiries') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Marketing"
          title="Inquiries"
          description="Venue and event inquiries routed to the marketing team."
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
                  <p><strong>Property/Event:</strong> {selectedInquiry.propertyName}</p>
                </div>
                <div>
                  <h4 className="font-semibold mb-2">Message</h4>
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
                  placeholder="Thanks for reaching out. Here are the event package details."
                  rows={4}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={staffMustWait || !responseText.trim()}
                  onClick={async () => {
                    if (!selectedInquiry || !responseText.trim()) return;
                    const outcome = await sendInquiryResponse(selectedInquiry, responseText.trim(), REPLY_KEEPS_OPEN);
                    const feedback = inquiryResponseFeedback(outcome, 'respond');
                    toast[feedback.level](feedback.message);
                    // Keep the dialog open and the typed text intact on failure, so the staff
                    // member's words are not silently thrown away by a rejected write.
                    if (outcome === 'failed') return;
                    setInquiries((prev) =>
                      prev.map((inq) =>
                        inq.id === selectedInquiry.id ? { ...inq, response: responseText, status: REPLY_KEEPS_OPEN } : inq
                      )
                    );
                    setSelectedInquiry(null);
                    setResponseText('');
                  }}
                >
                  Send Response
                </Button>
                <Button variant="outline" onClick={() => setSelectedInquiry(null)}>
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {marketingInquiries.length === 0 ? (
          <DashboardEmptyState
            title="No venue/event inquiries yet"
            description="Questions routed to the marketing team will show up here."
            icon={MessageSquare}
          />
        ) : (
          <div className="space-y-4">
            {marketingInquiries.map((inquiry) => (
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
                      <p className="text-muted-foreground">{inquiry.propertyName}</p>
                      <p className="text-sm text-muted-foreground">{inquiry.message}</p>
                    <RecordDates record={inquiry} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => setSelectedInquiry(inquiry)}>
                        {/* A reply to a closed inquiry is a follow-up, appended to its history. */}
                        {inquiry.status === 'Resolved' ? 'Add follow-up' : 'Respond'}
                      </Button>
                      {/* The LAST copy of a defect already fixed on Accountant and Broker:
                          the row rendered unconditionally, so pressing it on a closed
                          inquiry re-sent the old response, wrote a new history row and
                          notified the customer again about something already resolved. */}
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
                      <TransferMenu kind="inquiry" record={inquiry} />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (currentPage === 'appointments') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Marketing"
          title="Appointment Requests"
          description="Appointments routed to the marketing team; pending ones can be confirmed here."
        />
        <div className="space-y-4">
          {appointmentRequests.map((appointment) => (
            <Card key={appointment.id}>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{appointment.clientName}</h2>
                      <DomainStatus domain="appointment" status={appointment.status} />
                      {appointment.eventCategory ? (
                        <Badge variant="outline">{EVENT_CATEGORY_SHORT[appointment.eventCategory]}</Badge>
                      ) : null}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <span className="figure">{formatDate(appointment.date)}</span> at {formatAppointmentTime(appointment.time)} · {appointment.propertyName}
                    </div>
                    {appointment.notes ? <p className="text-sm text-muted-foreground">Notes: {appointment.notes}</p> : null}
                    <RecordDates record={appointment} />
                    {appointment.status !== 'Pending' && appointment.responseNote ? (
                      <p className="text-sm text-muted-foreground">Response: {appointment.responseNote}</p>
                    ) : null}
                    {/* Team QA 2026-10-25: reply back and forth with the customer, one turn at a time. */}
                    <ReplyThread kind="appointments" record={appointment} viewer="staff" />
                  </div>
                  <div className="space-y-2 lg:w-80">
                    {appointment.status === 'Pending' && (
                      <>
                        <label htmlFor={`confirm-note-${appointment.id}`} className="text-sm font-medium block">
                          Message to the customer (optional)
                        </label>
                        <Textarea
                          id={`confirm-note-${appointment.id}`}
                          rows={3}
                          maxLength={500}
                          placeholder="e.g. See you at the Bulacan office; please bring a valid ID."
                          value={confirmNotes[appointment.id] ?? ''}
                          onChange={(e) => setConfirmNotes((prev) => ({ ...prev, [appointment.id]: e.target.value }))}
                        />
                        <CharCount value={confirmNotes[appointment.id] ?? ''} max={500} />
                        <Button
                          size="sm"
                          disabled={isPending(appointment.id) || Boolean(conflictWarnings[appointment.id])}
                          onClick={() => {
                            if (clearToConfirm(appointment)) void confirmAppointment(appointment);
                          }}
                        >
                          <CheckCircle className="h-4 w-4 mr-1" /> Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="ml-2"
                          disabled={isPending(appointment.id)}
                          onClick={() => void changeStatus(appointment, 'Cancelled', confirmNotes[appointment.id]?.trim() || 'Declined by marketing coordinator')}
                        >
                          <XCircle className="h-4 w-4 mr-1" /> Decline
                        </Button>
                        <TransferMenu kind="appointment" record={appointment} />
                        {renderConflict(appointment, () => void confirmAppointment(appointment))}
                      </>
                    )}
                    {appointment.status === 'Confirmed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending(appointment.id) || !appointmentDayReached(appointment.date)}
                        title={appointmentDayReached(appointment.date) ? undefined : 'Available from the appointment day'}
                        onClick={() => void changeStatus(appointment, 'Completed', 'Marked as completed')}
                      >
                        <CheckCircle className="h-4 w-4 mr-1" /> Mark Complete
                      </Button>
                    )}
                    {appointment.status !== 'Pending' && appointment.status !== 'Confirmed' && (
                      <Badge variant="outline">No action</Badge>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (currentPage === 'calendar') {
    return <MarketingCalendarPage appointments={marketingAppointments} currentUserUid={auth.currentUser?.uid ?? ''} />;
  }

  if (currentPage === 'events') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeader
          eyebrow="Marketing"
          title="Events"
          description="The marketing team's own events from the Calendar. Customers' event and venue bookings are on Appointments."
        />
        {teamEvents.length === 0 ? (
          <EmptyState
            icon={PartyPopper}
            title="No events yet"
            hint="Add an event on the Calendar page (Type: Event) and it appears here."
          />
        ) : (
          <div className="space-y-4">
            {teamEvents.map(({ event, start, end, upcoming }) => (
              <Card key={event.id}>
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{event.title}</h2>
                    <DomainStatus domain="appointment" status={event.status} />
                    {!upcoming ? <Badge variant="outline">Past</Badge> : null}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5" />
                      <span className="figure">{formatDateTime(start)}</span>
                      {end ? <> to <span className="figure">{formatDateTime(end)}</span></> : null}
                    </span>
                    {event.clientName ? <span>{event.clientName}</span> : null}
                    {event.contact ? (
                      <span className="flex min-w-0 items-center gap-1">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        <span className="min-w-0 break-all">{event.contact}</span>
                      </span>
                    ) : null}
                  </div>
                  {event.notes ? <p className="mt-2 text-sm text-muted-foreground">Notes: {event.notes}</p> : null}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Default dashboard
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        eyebrow="Marketing"
        title="Marketing Coordinator Dashboard"
        description={
          <>
            Manage venues, events, inquiries, and appointments
            {isLoading ? <span className="mt-2 block">Loading latest data...</span> : null}
          </>
        }
      />

      {/* Mock defense 2026-10-21 (M20, M21): the scope's §7.5 order -- schedules, customer requests,
          ongoing events, follow-ups -- with the summary tiles first and the graphs last. */}
      <div className="mb-10 stat-strip grid grid-cols-1 rounded-surface border border-border bg-card sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between gap-3 px-6 py-5">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Confirmed Appointments</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{metrics.confirmedAppointments}</p>
            <p className="text-xs text-muted-foreground">Ready for follow-up</p>
          </div>
          <CheckCircle className="h-5 w-5 shrink-0 text-muted-foreground" />
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-5">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Pending Inquiries</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{metrics.pendingInquiries}</p>
            <p className="text-xs text-muted-foreground">Venue/event inquiries</p>
          </div>
          <MessageSquare className="h-5 w-5 shrink-0 text-muted-foreground" />
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-5">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Pending Appointments</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{metrics.pendingAppointments}</p>
            <p className="text-xs text-muted-foreground">Need confirmation</p>
          </div>
          <Calendar className="h-5 w-5 shrink-0 text-muted-foreground" />
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-5">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Upcoming Events</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{metrics.upcomingEvents}</p>
            <p className="text-xs text-muted-foreground">The team&apos;s own, from the Calendar</p>
          </div>
          <PartyPopper className="h-5 w-5 shrink-0 text-muted-foreground" />
        </div>
      </div>

      {/* QA 2026-10-18: the dashboard counted confirmed requests but listed none. Soonest first. */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Confirmed requests</CardTitle>
        </CardHeader>
        <CardContent>
          {confirmedRequests.length === 0 ? (
            <DashboardEmptyState
              title="No confirmed requests yet"
              description="Appointments you confirm appear here, soonest first."
              icon={CheckCircle}
            />
          ) : (
            <ul className="divide-y">
              {confirmedRequests.map((appointment) => (
                <li key={appointment.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-medium">{appointment.clientName}</p>
                    <p className="text-sm text-muted-foreground">
                      <span className="figure">{formatDate(appointment.date)}</span> at {formatAppointmentTime(appointment.time)} · {appointment.type}
                      {appointment.propertyName ? ` · ${appointment.propertyName}` : ''}
                    </p>
                    {appointment.responseNote ? (
                      <p className="text-sm text-muted-foreground">Response: {appointment.responseNote}</p>
                    ) : null}
                  </div>
                  <DomainStatus domain="appointment" status={appointment.status} className="shrink-0" />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* §7.5 "Ongoing events" and "Follow-ups", from the coordinator's own calendar entries. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ongoing events</CardTitle>
          </CardHeader>
          <CardContent>
            {ongoingEvents.length === 0 ? (
              <EmptyState
                icon={PartyPopper}
                title="Nothing is under way today."
                hint="Calendar entries in progress or starting today appear here."
              />
            ) : (
              <ul className="divide-y">
                {ongoingEvents.map((item) => (
                  <li key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-medium">{item.title}</p>
                      <p className="text-sm text-muted-foreground">
                        <span className="figure">{formatDateTime(item.start)}</span>
                        {' to '}
                        <span className="figure">{formatDateTime(item.end)}</span>
                        {' · '}
                        {(item.raw as MarketingEventRecord).type}
                      </p>
                    </div>
                    <DomainStatus domain="event" status={item.status} className="shrink-0" />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Follow-ups</CardTitle>
          </CardHeader>
          <CardContent>
            {followUps.length === 0 ? (
              <EmptyState
                icon={ListTodo}
                title="No follow-ups scheduled."
                hint="Add one on the Calendar with the Follow-up type."
              />
            ) : (
              <ul className="divide-y">
                {followUps.map((item) => {
                  const entry = item.raw as MarketingEventRecord;
                  return (
                    <li key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-medium">{item.title}</p>
                        <p className="text-sm text-muted-foreground">
                          <span className="figure">{formatDateTime(item.start)}</span>
                          {entry.clientName ? ` · ${entry.clientName}` : ''}
                        </p>
                      </div>
                      <DomainStatus domain="event" status={item.status} className="shrink-0" />
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-10 space-y-4">
        <h2 className="font-display text-xl font-semibold text-foreground">Analytics</h2>
        <AnalyticsSection>
          <CategoryBars
            title="Inquiries by status"
            points={analytics.inquiriesByStatus}
            emptyNote="No marketing inquiries yet."
          />
          <CategoryBars
            title="Appointments by status"
            points={analytics.appointmentsByStatus}
            emptyNote="No marketing appointments yet."
          />
          <TrendLine title="Inquiries per month" points={analytics.inquiriesTrend} />
          <TrendLine title="Appointments per month" points={analytics.appointmentsTrend} />
        </AnalyticsSection>
      </div>
    </div>
  );
}

