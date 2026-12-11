'use client';
import { useState } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command';
import { Check } from 'lucide-react';
import type { PaymentScheduleRecord } from '@/lib/financial';

export interface TransferCustomer {
  id: string;
  name: string;
  email?: string;
}

/**
 * "Transfer to another account" on a linked schedule (team QA 2026-10-26, Bench: move everything).
 * The house moves to the chosen customer with its schedule and its payments; the server does the
 * moving (`property_transfer` in `/api/approve-pending`).
 */
export function ScheduleTransferDialog({
  schedule,
  fromName,
  customers,
  saving,
  onOpenChange,
  onSubmit,
}: {
  schedule: PaymentScheduleRecord | null;
  fromName: string;
  /** Every active customer except the current holder. */
  customers: TransferCustomer[];
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (to: TransferCustomer) => void;
}) {
  const [forId, setForId] = useState<string | null>(null);
  const [picked, setPicked] = useState<TransferCustomer | null>(null);
  // Render-time reset when a different schedule opens (the SchedulePaymentDialog pattern).
  if ((schedule?.id ?? null) !== forId) {
    setForId(schedule?.id ?? null);
    setPicked(null);
  }
  const property = schedule?.propertyName ?? 'this property';

  return (
    <Dialog open={!!schedule} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card">
        <DialogHeader>
          <DialogTitle>Transfer {property}</DialogTitle>
          <DialogDescription>
            Moves {property} from {fromName} to another customer, with its payment schedule and every payment and
            reservation recorded for it. Both customers are notified.
          </DialogDescription>
        </DialogHeader>
        <Command className="rounded-control border">
          <CommandInput placeholder="Search customer..." />
          <CommandList className="max-h-56">
            <CommandEmpty>No customer found.</CommandEmpty>
            <CommandGroup>
              {customers.map((customer) => (
                <CommandItem key={customer.id} value={`${customer.name} ${customer.email ?? ''} ${customer.id}`} onSelect={() => setPicked(customer)}>
                  <Check className={`mr-2 h-4 w-4 ${picked?.id === customer.id ? 'opacity-100' : 'opacity-0'}`} />
                  {customer.name}
                  {customer.email ? <span className="ml-2 text-xs text-muted-foreground">{customer.email}</span> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={saving || !picked} onClick={() => picked && onSubmit(picked)}>
            {saving ? 'Transferring…' : picked ? `Transfer to ${picked.name}` : 'Transfer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
