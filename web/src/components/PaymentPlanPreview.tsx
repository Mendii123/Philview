'use client';

import React from 'react';
import { paymentPlanPreview } from '@/lib/paymentPlanPreview';
import { useMoneyFormatter } from '@/lib/moneyVisibility';

/**
 * "Payment overview" beside a Create Payment Schedule or Issue Price Quotation form (team QA
 * 2026-10-27, QC-9 / QC-15): the monthly total and what it adds up to, recomputed on every keystroke.
 * An estimate of what saving will create, worded as one: nothing here is written anywhere.
 */
export function PaymentPlanPreview({
  base,
  downPayment,
  interestRate,
  termMonths,
  baseLabel,
}: {
  base: number;
  downPayment: number;
  interestRate: number;
  termMonths: number;
  /** What `base` is: "Left to pay" or "Property price". */
  baseLabel: string;
}) {
  // Respondent feedback 2026-10-27 (item 10): hidden until the header's eye switch shows amounts.
  const money = useMoneyFormatter();
  const plan = paymentPlanPreview({ base, downPayment, interestRate, termMonths });
  const rows: Array<[label: string, value: string, strong?: boolean]> = plan
    ? [
        [baseLabel, money(base)],
        ['Down payment', money(plan.downPayment)],
        ['Amount financed', money(plan.financed)],
        [`Monthly amortization (${plan.termMonths} months)`, money(plan.monthly), true],
        ['Total interest', money(plan.totalInterest)],
        ['Total of monthly payments', money(plan.totalOfPayments)],
        ['Total with down payment', money(plan.totalCost)],
      ]
    : [];

  return (
    <section aria-label="Payment overview" className="border border-border p-4" data-testid="payment-plan-preview">
      <h3 className="text-sm font-medium">Payment overview</h3>
      {plan ? (
        <dl className="mt-3 space-y-1.5 text-sm">
          {rows.map(([label, value, strong]) => (
            <div key={label} className={`flex items-baseline justify-between gap-4 ${strong ? 'border-y border-border py-1.5 font-semibold' : ''}`}>
              <dt className={strong ? '' : 'text-muted-foreground'}>{label}</dt>
              <dd className="figure text-right">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          Choose a property and fill in the down payment, interest rate and term to see the monthly total.
        </p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">An estimate from the figures above; nothing is saved until you submit.</p>
    </section>
  );
}
