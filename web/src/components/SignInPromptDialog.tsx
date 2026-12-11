'use client';

import React from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * Team QA batch 6 (QF-4): a signed-out visitor who opens a listing on Properties & Lots or Featured
 * Projects is asked to sign in or register first, instead of being taken to the listing.
 */
export function SignInPromptDialog({ name, onClose, onNavigate }: { name: string | null; onClose: () => void; onNavigate: (page: string) => void }) {
  return (
    <Dialog open={name !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sign in to view full details</DialogTitle>
          <DialogDescription>
            {name ? `Log in or create a free account to see ${name}'s price, specifications, 3D view and booking options.` : null}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => { onClose(); onNavigate('login'); }}>Create account</Button>
          <Button onClick={() => { onClose(); onNavigate('login'); }}>Log in</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
