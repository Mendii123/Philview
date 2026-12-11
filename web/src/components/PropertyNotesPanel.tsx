'use client';
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Textarea } from './ui/textarea';
import { Button } from './ui/button';
import { getPropertyNote, savePropertyNote } from '@/lib/propertyNotes';

interface PropertyNotesPanelProps {
  propertyId: string;
  staffUserId: string;
}

/**
 * A staff member's private notes on this property (3e). Never shown to a customer -- only
 * rendered when `PropertyDetailPage` receives a `staffUserId`. One person's notes, so this
 * loads once on mount and saves on an explicit click, rather than a live subscription.
 */
export function PropertyNotesPanel({ propertyId, staffUserId }: PropertyNotesPanelProps) {
  const [note, setNote] = useState('');
  const [savedNote, setSavedNote] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    getPropertyNote(staffUserId, propertyId)
      .then((entry) => {
        if (!isMounted) return;
        setNote(entry?.note ?? '');
        setSavedNote(entry?.note ?? '');
      })
      .catch((error) => {
        console.error('Failed to load property note', error);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [staffUserId, propertyId]);

  const hasUnsavedChanges = note !== savedNote;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await savePropertyNote(staffUserId, propertyId, note);
      setSavedNote(note);
      toast.success('Note saved.');
    } catch (error) {
      console.error('Failed to save property note', error);
      toast.error('Could not save your note. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-base">My Notes</CardTitle>
        <p className="text-xs text-muted-foreground">
          Private to you -- other staff cannot see this.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Jot down anything you want to remember about this property..."
          rows={4}
          disabled={isLoading}
        />
        <div className="flex items-center justify-end gap-2">
          <Button
            size="sm"
            onClick={handleSave}
            disabled={isLoading || isSaving || !hasUnsavedChanges}
          >
            {isSaving ? 'Saving...' : 'Save Note'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
