'use client';
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { Textarea } from '../../ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '../../ui/dialog';
import { Card, CardContent } from '../../ui/card';
import { Badge } from '../../ui/badge';
import { MapPin } from 'lucide-react';
import { EmptyState } from '../../EmptyState';
import { subscribeToVenues, createVenue, updateVenue, archiveVenue, type Venue } from '@/lib/venues';

export function VenueManager() {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Venue | null>(null);
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToVenues(setVenues, (error) => {
      console.error('Failed to load venues', error);
      toast.error('Could not load venues.');
    });
    return () => unsubscribe();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCapacity('');
    setNotes('');
    setOpen(true);
  };

  const openEdit = (venue: Venue) => {
    setEditing(venue);
    setName(venue.name);
    setCapacity(venue.capacity != null ? String(venue.capacity) : '');
    setNotes(venue.notes ?? '');
    setOpen(true);
  };

  const save = async () => {
    if (!name.trim()) {
      toast.error('Venue name is required.');
      return;
    }
    setIsSaving(true);
    try {
      const capacityNumber = capacity.trim() ? Number(capacity) : undefined;
      if (editing) {
        await updateVenue(editing.id, { name: name.trim(), capacity: capacityNumber, notes: notes.trim() || undefined });
        toast.success('Venue updated.');
      } else {
        await createVenue({ name: name.trim(), capacity: capacityNumber, notes: notes.trim() || undefined });
        toast.success('Venue added.');
      }
      setOpen(false);
    } catch (error) {
      console.error('Failed to save venue', error);
      toast.error('Could not save the venue. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const activeVenues = venues.filter((v) => v.active);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-muted-foreground">Venues</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" onClick={openCreate}>+ Add Venue</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editing ? 'Edit Venue' : 'Add Venue'}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label htmlFor="venue-name">Name</Label>
                <Input id="venue-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Grand Ballroom" />
              </div>
              <div>
                <Label htmlFor="venue-capacity">Capacity</Label>
                <Input id="venue-capacity" type="number" min={0} value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="Optional" />
              </div>
              <div>
                <Label htmlFor="venue-notes">Notes</Label>
                <Textarea id="venue-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={isSaving}>Cancel</Button>
              <Button onClick={save} disabled={isSaving}>{isSaving ? 'Saving…' : 'Save'}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {activeVenues.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="No venues yet."
          hint="Add one to start tracking bookings."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {activeVenues.map((venue) => (
            <Card key={venue.id}>
              <CardContent className="p-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium truncate">{venue.name}</p>
                  {venue.capacity != null && (
                    <Badge variant="outline" className="mt-1">Capacity {venue.capacity}</Badge>
                  )}
                  {venue.notes && <p className="text-xs text-muted-foreground mt-1">{venue.notes}</p>}
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(venue)}>Edit</Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await archiveVenue(venue.id);
                        toast.success('Venue archived.');
                      } catch (error) {
                        console.error('Failed to archive venue', error);
                        toast.error('Could not archive the venue.');
                      }
                    }}
                  >
                    Archive
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
