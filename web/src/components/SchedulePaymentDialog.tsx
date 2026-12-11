'use client';
import { useState } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { formatDate } from '@/lib/dateFormat';
import { currentDuePeriod } from '@/lib/schedulePeriod';
import type { FinancialPaymentMethod, PaymentScheduleRecord } from '@/lib/financial';
import { useMoneyFormatter } from '@/lib/moneyVisibility';

export interface SchedulePaymentInput {
  amount: number;
  paymentMethod: FinancialPaymentMethod;
  referenceNumber: string;
  description: string;
  /** The day the customer paid at the office, `YYYY-MM-DD` (team QA 2026-10-26). */
  recordedDate: string;
}

/**
 * "Record this month's payment" on a payment schedule (team QA 2026-10-25). Prefilled with what is
 * left on the first unpaid period; saving records a real Payment transaction linked to the property,
 * so the ledger, the balance, the customer's notice and the paid period all move together. The money
 * itself was received at the Philstar office: Philview takes no online payments.
 */
export function SchedulePaymentDialog({
  schedule,
  customerName,
  defaultReference,
  defaultDate,
  title = "Record this month's payment",
  saving,
  onOpenChange,
  onSubmit,
}: {
  schedule: PaymentScheduleRecord | null;
  customerName: string;
  defaultReference: string;
  /** Today on the accountant's clock, `YYYY-MM-DD`. */
  defaultDate: string;
  /** The schedule button's own words (team QA 2026-10-27, batch 5, QE-2: "next month's" once this month is paid). */
  title?: string;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: SchedulePaymentInput) => void;
}) {
  // Respondent feedback 2026-10-27 (item 10): hidden until the header's eye switch shows amounts.
  const money = useMoneyFormatter();
  const due = schedule ? currentDuePeriod(schedule.payments) : null;
  const [forId, setForId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<FinancialPaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState('');
  // Render-time reset when a different schedule opens (the FaqsPage / PropertyModelDialog pattern).
  if ((schedule?.id ?? null) !== forId) {
    setForId(schedule?.id ?? null);
    setAmount(due ? String(due.amountDue) : '');
    setMethod('cash');
    setReference(defaultReference);
    setPaidOn(defaultDate);
  }
  const amountNum = Number(amount);
  const amountOk = Number.isFinite(amountNum) && amountNum > 0;
  // A payment is recorded after it was made, never ahead of it.
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(paidOn) && paidOn <= defaultDate;
  const property = schedule?.propertyName ?? 'this property';

  return (
    <Dialog open={!!schedule} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {customerName} — {property}. Record a payment the customer already made at the Philstar office. Philview
            does not accept online payments.
          </DialogDescription>
        </DialogHeader>
        {due ? (
          <div className="space-y-4">
            <p className="text-sm">
              Period <span className="figure">{due.periodNumber}</span>, due{' '}
              <span className="figure">{formatDate(due.dueDate)}</span>: <span className="figure">{money(due.amountDue)}</span> left.
            </p>
            <div>
              <Label htmlFor="schedule-payment-amount">Amount received</Label>
              <Input id="schedule-payment-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div>
              <Label id="schedule-payment-method-label">Payment method</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as FinancialPaymentMethod)}>
                <SelectTrigger aria-labelledby="schedule-payment-method-label" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="bank-transfer">Bank Transfer</SelectItem>
                  <SelectItem value="check">Check</SelectItem>
                  <SelectItem value="not-specified">Not specified</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="schedule-payment-date">Date of payment</Label>
              <Input id="schedule-payment-date" type="date" max={defaultDate} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="schedule-payment-reference">Reference number</Label>
              <Input id="schedule-payment-reference" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Every period of this schedule is already paid.</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {due ? (
            <Button
              disabled={saving || !amountOk || !dateOk}
              onClick={() =>
                onSubmit({
                  amount: amountNum,
                  paymentMethod: method,
                  referenceNumber: reference.trim(),
                  recordedDate: paidOn,
                  description: `Monthly payment, period ${due.periodNumber} (${property})`,
                })
              }
            >
              {saving ? 'Recording…' : 'Record payment'}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
