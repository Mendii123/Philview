'use client';
import { auth } from '@/lib/firebaseClient';
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Calendar as BigCalendar, dateFnsLocalizer, type View } from 'react-big-calendar';
// date-fns v3+ moved to named exports from the package root and from `date-fns/locale` — this
// repo pins date-fns ^4.4.0, so use that shape, not the old per-file default-export imports
// (`date-fns/format` etc.) that only worked pre-v3.
import { format, parse, startOfWeek, getDay } from 'date-fns';
import { enUS } from 'date-fns/locale';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import { Card, CardContent } from '../../ui/card';
import { Button } from '../../ui/button';
import { DomainStatus } from '../../DomainStatus';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { Textarea } from '../../ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../../ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '../../ui/command';
import { Check, ChevronsUpDown } from 'lucide-react';
import { updateAppointmentStatus, type AppointmentRecord } from '@/lib/appointments';
import { useGuardedWrite } from '@/lib/useGuardedWrite';
import { ConfirmDestructive } from '@/components/ConfirmDestructive';
import {
  subscribeToMarketingEvents,
  createMarketingEvent,
  updateMarketingEvent,
  deleteMarketingEvent,
  MARKETING_EVENT_TYPES,
  type MarketingEventRecord,
  type MarketingEventType,
  type MarketingEventStatus,
} from '@/lib/marketingEvents';
import { subscribeToVenues, type Venue } from '@/lib/venues';
import { mergeMarketingCalendarItems, findVenueConflicts, type CalendarItem } from '@/lib/marketingCalendar';
import { VenueManager } from './VenueManager';
import { Notice } from '@/components/Notice';
import { PageHeader } from '../../PageHeader';
import { formatDateTime } from '@/lib/dateFormat';

const locales = { 'en-US': enUS };
const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales });

const EVENT_STATUSES: MarketingEventStatus[] = ['Pending', 'Confirmed', 'Completed', 'Cancelled', 'Rescheduled', 'No-show'];

interface MarketingCalendarPageProps {
  appointments: AppointmentRecord[];
  currentUserUid: string;
}

type FormState = {
  title: string;
  type: MarketingEventType;
  venueId: string;
  date: string;
  startTime: string;
  endTime: string;
  clientName: string;
  attendees: string;
  contact: string;
  notes: string;
  status: MarketingEventStatus;
};

const emptyForm: FormState = {
  title: '',
  type: 'Event',
  venueId: '',
  date: '',
  startTime: '',
  endTime: '',
  clientName: '',
  attendees: '',
  contact: '',
  notes: '',
  status: 'Pending',
};

async function scheduleForCustomer(input: { customerId: string; title: string; date: string; time: string; eventType: string }): Promise<boolean> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) return false;
  const res = await fetch('/api/marketing-schedule', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(input),
  });
  return res.ok;
}

function toIso(date: string, time: string): string | null {
  if (!date || !time) return null;
  const parsed = new Date(`${date}T${time}:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function MarketingCalendarPage({ appointments, currentUserUid }: MarketingCalendarPageProps) {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [marketingEvents, setMarketingEvents] = useState<MarketingEventRecord[]>([]);
  const [view, setView] = useState<View>('month');
  // react-big-calendar's Prev/Today/Next toolbar only moves the grid when `date` is a
  // controlled prop paired with `onNavigate` — without both, the calendar defaults to
  // "today" and every navigation click is a no-op. Found live: clicking Next visibly did
  // nothing.
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [selected, setSelected] = useState<CalendarItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [isSaving, setIsSaving] = useState(false);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [clientQuery, setClientQuery] = useState('');

  /**
   * The names the §6.3 picker filters over — derived from data this page ALREADY holds, never
   * from a new listener.
   *
   * A `users/` subscription would have been the obvious source and is the wrong one: it is a 44th
   * `onSnapshot` streaming an entire top-level collection, on a dashboard that has no other reason
   * to read `users/`, to populate an optional field. `appointments` already carries the client
   * name for every booking a coordinator handles, and past `marketingEvents` carry every name one
   * has typed before — which is, in practice, exactly the set they are picking from.
   *
   * De-duplicated case-insensitively but rendered in original casing, so "maria santos" typed once
   * does not become a second entry beside "Maria Santos".
   */
  /**
   * The customer a name means, for telling them (QG-20). Names are not unique: two customers sharing
   * one resolve to nobody, because telling the wrong person is worse than telling no one.
   */
  const customerIdFor = (name: string) => {
    const key = name.trim().toLowerCase();
    const uids = new Set(appointments.filter((a) => a.userId && a.clientName.trim().toLowerCase() === key).map((a) => a.userId));
    return uids.size === 1 ? [...uids][0] : undefined;
  };

  const knownClientNames = useMemo(() => {
    const seen = new Map<string, string>();
    for (const name of [
      ...appointments.map((a) => a.clientName),
      ...marketingEvents.map((e) => e.clientName),
    ]) {
      const trimmed = name?.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) seen.set(key, trimmed);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [appointments, marketingEvents]);

  useEffect(() => {
    const unsubVenues = subscribeToVenues(setVenues, (error) => {
      console.error('Failed to load venues', error);
    });
    const unsubEvents = subscribeToMarketingEvents(setMarketingEvents, (error) => {
      console.error('Failed to load marketing events', error);
      toast.error('Could not load the calendar.');
    });
    return () => {
      unsubVenues();
      unsubEvents();
    };
  }, []);

  const items = useMemo(
    () => mergeMarketingCalendarItems(appointments, marketingEvents),
    [appointments, marketingEvents]
  );

  const venueName = (venueId?: string) => venues.find((v) => v.id === venueId)?.name;

  const conflicts = useMemo(() => {
    // Skip recomputing once a save is in flight: the live `marketingEvents` listener can
    // deliver the just-written doc from Firestore's local cache before this dialog closes,
    // and a brand-new create has no id to exclude with — without this guard, the event
    // would flash a "conflicts with itself" warning for an instant on every single save.
    if (isSaving) return [];
    const start = toIso(form.date, form.startTime);
    const end = toIso(form.date, form.endTime);
    if (!form.venueId || !start || !end) return [];
    return findVenueConflicts(
      { venueId: form.venueId, start: new Date(start), end: new Date(end), excludeId: editingEventId ?? undefined },
      items
    );
  }, [form.venueId, form.date, form.startTime, form.endTime, editingEventId, items, isSaving]);

  const openCreate = () => {
    setEditingEventId(null);
    setForm(emptyForm);
    setCreateOpen(true);
  };

  const openEditFromDetail = (event: MarketingEventRecord) => {
    const start = new Date(event.startAt);
    const end = new Date(event.endAt);
    const pad = (n: number) => String(n).padStart(2, '0');
    setEditingEventId(event.id);
    setForm({
      title: event.title,
      type: event.type,
      venueId: event.venueId ?? '',
      date: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
      startTime: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
      endTime: `${pad(end.getHours())}:${pad(end.getMinutes())}`,
      clientName: event.clientName ?? '',
      attendees: event.attendees != null ? String(event.attendees) : '',
      contact: event.contact ?? '',
      notes: event.notes ?? '',
      status: event.status,
    });
    setSelected(null);
    setCreateOpen(true);
  };

  const saveEvent = async () => {
    if (!form.title.trim()) {
      toast.error('Title is required.');
      return;
    }
    const startAt = toIso(form.date, form.startTime);
    const endAt = toIso(form.date, form.endTime);
    if (!startAt || !endAt) {
      toast.error('A valid date, start time and end time are required.');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        type: form.type,
        venueId: form.venueId || undefined,
        startAt,
        endAt,
        clientName: form.clientName.trim() || undefined,
        attendees: form.attendees.trim() ? Number(form.attendees) : undefined,
        contact: form.contact.trim() || undefined,
        notes: form.notes.trim() || undefined,
        status: form.status,
      };
      if (editingEventId) {
        await updateMarketingEvent(editingEventId, payload);
        toast.success('Event updated.');
      } else {
        await createMarketingEvent({ ...payload, assignedTo: currentUserUid });
        // shortcut: only a NEW entry reaches the customer; editing it later does not move their appointment.
        const customerId = customerIdFor(form.clientName);
        if (customerId) {
          const told = await scheduleForCustomer({
            customerId,
            title: payload.title,
            date: form.date,
            time: form.startTime,
            eventType: form.type,
          });
          if (told) toast.success('Added to the calendar and the customer\'s appointments.');
          else toast.warning('Added to the calendar, but the customer could not be told.');
        } else {
          toast.success('Event added to the calendar.');
        }
      }
      setCreateOpen(false);
    } catch (error) {
      console.error('Failed to save marketing event', error);
      toast.error('Could not save the event. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  // Q69: no optimistic update here (the list is an onSnapshot) and the catch already reports, so
  // the guard is supplying the in-flight disable -- without it a double-click notified twice.
  const { isPending, guard } = useGuardedWrite();

  const changeAppointmentStatus = (appt: AppointmentRecord, status: AppointmentRecord['status']) =>
    guard(appt.id, {
      write: async () => {
        await updateAppointmentStatus(appt.id, status, undefined, { notifyUid: appt.userId });
        toast.success(`Marked ${status}.`);
        setSelected(null);
      },
      errorMessage: 'Could not update the appointment.',
    });

  const changeEventStatus = (event: MarketingEventRecord, status: MarketingEventStatus) =>
    guard(event.id, {
      write: async () => {
        // The title is passed for the §6.6 notification text only — it is not written back.
        await updateMarketingEvent(event.id, { status }, { title: event.title });
        toast.success(`Marked ${status}.`);
        setSelected(null);
      },
      errorMessage: 'Could not update the event.',
    });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Calendar Activities"
        description="Venue bookings and events, in one view."
        actions={<Button onClick={openCreate}>+ Create Schedule</Button>}
      />

      <Card>
        <CardContent className="p-4">
          <VenueManager />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="philview-calendar p-4" style={{ height: 650 }}>
          <BigCalendar
            localizer={localizer}
            events={items}
            startAccessor="start"
            endAccessor="end"
            titleAccessor="title"
            views={['month', 'week', 'day', 'agenda']}
            view={view}
            onView={setView}
            date={calendarDate}
            onNavigate={setCalendarDate}
            style={{ height: '100%' }}
            onSelectEvent={(item) => setSelected(item as CalendarItem)}
          />
        </CardContent>
      </Card>

      {/* Detail panel */}
      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.title}</DialogTitle>
              </DialogHeader>
              <div className="space-y-2 text-sm">
                <p className="figure">{formatDateTime(selected.start)} – {formatDateTime(selected.end)}</p>
                {selected.venueId && <p>Venue: {venueName(selected.venueId) ?? 'Unknown'}</p>}
                <DomainStatus domain={selected.source === 'appointment' ? 'appointment' : 'event'} status={selected.status} />
              </div>
              <DialogFooter className="flex-wrap gap-2">
                {selected.source === 'appointment' ? (
                  <>
                    <Button size="sm" variant="outline" disabled={isPending(selected.id)} onClick={() => void changeAppointmentStatus(selected.raw as AppointmentRecord, 'Cancelled')}>Decline appointment</Button>
                    <Button size="sm" disabled={isPending(selected.id)} onClick={() => void changeAppointmentStatus(selected.raw as AppointmentRecord, 'Confirmed')}>Confirm</Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" variant="outline" onClick={() => openEditFromDetail(selected.raw as MarketingEventRecord)}>Edit</Button>
                    <Button size="sm" variant="outline" disabled={isPending(selected.id)} onClick={() => void changeEventStatus(selected.raw as MarketingEventRecord, 'Cancelled')}>Cancel event</Button>
                    <Button size="sm" disabled={isPending(selected.id)} onClick={() => void changeEventStatus(selected.raw as MarketingEventRecord, 'Completed')}>Mark Complete</Button>
                    <ConfirmDestructive
                      title="Delete this event?"
                      description={
                        <>
                          This permanently removes &ldquo;{selected.title}&rdquo; from the calendar for everyone and
                          cannot be undone. To keep the record but take it off the schedule, use Cancel event instead.
                        </>
                      }
                      confirmLabel="Delete event"
                      trigger={
                        <Button size="sm" variant="destructive" disabled={isPending(selected.id)}>
                          Delete
                        </Button>
                      }
                      onConfirm={() => {
                        void guard(selected.id, {
                          write: async () => {
                            await deleteMarketingEvent(selected.id);
                            toast.success('Event removed.');
                            setSelected(null);
                          },
                          errorMessage: 'Could not remove the event.',
                        });
                      }}
                    />
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Create / edit */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingEventId ? 'Edit Schedule' : 'Create Schedule'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="event-title">Title</Label>
              <Input id="event-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <Label id="type-label">Type</Label>
              <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as MarketingEventType })}>
                <SelectTrigger aria-labelledby="type-label" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MARKETING_EVENT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label id="venue-label">Venue</Label>
              <Select value={form.venueId || 'none'} onValueChange={(v) => setForm({ ...form, venueId: v === 'none' ? '' : v })}>
                <SelectTrigger aria-labelledby="venue-label" className="w-full"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {venues.filter((v) => v.active).map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label htmlFor="event-date">Date</Label>
                <Input id="event-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="event-start">Start</Label>
                <Input id="event-start" type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="event-end">End</Label>
                <Input id="event-end" type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
              </div>
            </div>
            {conflicts.length > 0 && (
              <Notice tone="warning">
                This venue already has {conflicts.length} booking{conflicts.length > 1 ? 's' : ''} overlapping this time
                ({conflicts.map((c) => c.item.title).join(', ')}). You can still save.
              </Notice>
            )}
            <div>
              <Label htmlFor="event-client">Customer name</Label>
              {/* Backlog §6.3 asks for a client name "which can be filtered". It stays FREE TEXT
                  underneath — a venue consultation or a walk-in has no `users/` row, and a picker
                  that refused those names would make the field unusable for the cases it exists
                  for. So: type to filter known names, or keep typing and use what you typed. */}
              <Popover open={clientPickerOpen} onOpenChange={setClientPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    id="event-client"
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between font-normal"
                  >
                    <span className={form.clientName ? '' : 'text-muted-foreground'}>
                      {form.clientName || 'Optional — search or type a name'}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                  <Command>
                    <CommandInput
                      placeholder="Search or type a name..."
                      value={clientQuery}
                      onValueChange={setClientQuery}
                    />
                    <CommandList>
                      <CommandEmpty>No matching name yet — use the option above to keep it.</CommandEmpty>
                      {clientQuery.trim() && (
                        <CommandGroup>
                          <CommandItem
                            value={`__use__${clientQuery}`}
                            onSelect={() => {
                              setForm((prev) => ({ ...prev, clientName: clientQuery.trim() }));
                              setClientPickerOpen(false);
                            }}
                          >
                            <Check className="mr-2 h-4 w-4 opacity-0" />
                            Use &ldquo;{clientQuery.trim()}&rdquo;
                          </CommandItem>
                        </CommandGroup>
                      )}
                      <CommandGroup heading="Known customers">
                        {knownClientNames.map((name) => (
                          <CommandItem
                            key={name}
                            value={name}
                            onSelect={() => {
                              setForm((prev) => ({ ...prev, clientName: name }));
                              setClientPickerOpen(false);
                            }}
                          >
                            <Check className={`mr-2 h-4 w-4 ${name === form.clientName ? 'opacity-100' : 'opacity-0'}`} />
                            {name}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                      {form.clientName && (
                        <CommandGroup>
                          <CommandItem
                            value="__clear__"
                            onSelect={() => {
                              setForm((prev) => ({ ...prev, clientName: '' }));
                              setClientPickerOpen(false);
                            }}
                          >
                            <Check className="mr-2 h-4 w-4 opacity-0" />
                            Clear
                          </CommandItem>
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="event-attendees">Attendees</Label>
                <Input id="event-attendees" type="number" min={0} value={form.attendees} onChange={(e) => setForm({ ...form, attendees: e.target.value })} placeholder="Optional" />
              </div>
              <div>
                <Label htmlFor="event-contact">Contact</Label>
                <Input id="event-contact" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="Optional" />
              </div>
            </div>
            <div>
              <Label id="status-label">Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as MarketingEventStatus })}>
                <SelectTrigger aria-labelledby="status-label" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EVENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="event-notes">Notes</Label>
              <Textarea id="event-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={isSaving}>Cancel</Button>
            <Button onClick={saveEvent} disabled={isSaving}>{isSaving ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
